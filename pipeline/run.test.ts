import {
    afterEach,
    beforeEach,
    describe,
    expect,
    mock,
    spyOn,
    test,
} from 'bun:test'

import { type Brief, briefSchema } from '@/lib/domain/brief'
import { REPOS } from '@/lib/domain/repos'
import * as commits from '@/pipeline/github/commits'
import * as releases from '@/pipeline/github/releases'

import * as draft from './draft'
import * as enrich from './enrich'
import * as publish from './publish'
import { run } from './run'
import * as triage from './triage'

const briefWindow = {
    since: '2026-11-10T06:00:00.000Z',
    until: '2026-11-17T06:00:00.000Z',
    week: '2026-11-17',
}

let published: Brief[] = []

beforeEach(() => {
    published = []
    spyOn(commits, 'fetchCommits').mockImplementation(async config => ({
        dropped: 0,
        kept: [
            {
                prNumber: 1,
                sha: 'a',
                title: 'Fix a thing (#1)',
                url: `https://github.com/${config.owner}/${config.repo}/commit/a`,
            },
        ],
        label: config.label,
        total: 1,
    }))
    spyOn(releases, 'fetchReleases').mockResolvedValue([])
    spyOn(triage, 'triage').mockResolvedValue({ failed: 0, picks: [] })
    spyOn(enrich, 'enrich').mockResolvedValue([])
    spyOn(draft, 'draft').mockResolvedValue([])
    spyOn(publish, 'publishBrief').mockImplementation(async brief => {
        published.push(brief)
    })
})

afterEach(() => {
    mock.restore()
})

describe('run', () => {
    test('a dry run fetches commits only and publishes nothing', async () => {
        await run(briefWindow, true)

        expect(commits.fetchCommits).toHaveBeenCalledTimes(REPOS.length)
        expect(releases.fetchReleases).not.toHaveBeenCalled()
        expect(triage.triage).not.toHaveBeenCalled()
        expect(publish.publishBrief).not.toHaveBeenCalled()
    })

    test('publishes a quiet week that the site accepts when nothing is picked', async () => {
        await run(briefWindow, false)

        expect(published).toHaveLength(1)
        const [brief] = published
        expect(brief?.quiet).toBe(true)
        expect(brief?.items).toEqual([])
        expect(briefSchema.safeParse(brief).success).toBe(true)
    })

    function pickOf(pr: number) {
        return { kind: 'fix' as const, pr, reason: 'r', repo: 'react' }
    }

    function itemOf(pr: number) {
        return {
            ...pickOf(pr),
            action: 'a',
            code: null,
            detail: 'd',
            headline: 'h',
        }
    }

    test('records skipped drafts in the brief when the loss is small', async () => {
        const picks = [1, 2, 3, 4].map(pickOf)
        spyOn(triage, 'triage').mockResolvedValue({ failed: 0, picks })
        spyOn(draft, 'draft').mockResolvedValue([1, 2, 3].map(itemOf))

        await run(briefWindow, false)

        expect(published[0]?.skipped).toEqual({ draft: 1, triage: 0 })
    })

    test('refuses to publish when more than a third of the drafts failed', async () => {
        const picks = [1, 2, 3, 4].map(pickOf)
        spyOn(triage, 'triage').mockResolvedValue({ failed: 0, picks })
        spyOn(draft, 'draft').mockResolvedValue([itemOf(1)])

        await expect(run(briefWindow, false)).rejects.toThrow('incomplete week')
        expect(published).toHaveLength(0)
    })

    test('refuses to publish when too many repos failed triage', async () => {
        spyOn(triage, 'triage').mockResolvedValue({
            failed: 2,
            picks: [pickOf(1)],
        })

        await expect(run(briefWindow, false)).rejects.toThrow('incomplete week')
    })

    test('lets a publish failure fail the run', async () => {
        spyOn(publish, 'publishBrief').mockRejectedValue(new Error('denied'))

        await expect(run(briefWindow, false)).rejects.toThrow('denied')
    })
})
