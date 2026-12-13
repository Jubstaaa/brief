import { beforeEach, describe, expect, test, vi } from 'vitest'

import { type Brief, briefSchema } from '@/lib/domain/brief'
import { REPOS } from '@/lib/domain/repos'
import * as commits from '@/pipeline/github/commits'
import * as releases from '@/pipeline/github/releases'

import * as draft from './draft'
import * as enrich from './enrich'
import * as publish from './publish'
import { run } from './run'
import * as triage from './triage'

vi.mock('@/pipeline/github/commits', { spy: true })
vi.mock('@/pipeline/github/releases', { spy: true })
vi.mock('./draft', { spy: true })
vi.mock('./enrich', { spy: true })
vi.mock('./publish', { spy: true })
vi.mock('./triage', { spy: true })

const briefWindow = {
    since: '2026-11-10T06:00:00.000Z',
    until: '2026-11-17T06:00:00.000Z',
    week: '2026-11-17',
}

let published: Brief[] = []

beforeEach(() => {
    vi.clearAllMocks()
    published = []
    vi.mocked(commits.fetchCommits).mockImplementation(async config => ({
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
    vi.mocked(releases.fetchReleases).mockResolvedValue([])
    vi.mocked(triage.triage).mockResolvedValue({ failed: 0, picks: [] })
    vi.mocked(enrich.enrich).mockResolvedValue([])
    vi.mocked(draft.draft).mockResolvedValue([])
    vi.mocked(publish.publishBrief).mockImplementation(async brief => {
        published.push(brief)
    })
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

        vi.mocked(triage.triage).mockResolvedValue({ failed: 0, picks })
        vi.mocked(draft.draft).mockResolvedValue([1, 2, 3].map(itemOf))

        await run(briefWindow, false)

        expect(published[0]?.skipped).toEqual({ draft: 1, triage: 0 })
    })

    test('refuses to publish when more than a third of the drafts failed', async () => {
        const picks = [1, 2, 3, 4].map(pickOf)

        vi.mocked(triage.triage).mockResolvedValue({ failed: 0, picks })
        vi.mocked(draft.draft).mockResolvedValue([itemOf(1)])

        await expect(run(briefWindow, false)).rejects.toThrow('incomplete week')
        expect(published).toHaveLength(0)
    })

    test('refuses to publish when too many repos failed triage', async () => {
        vi.mocked(triage.triage).mockResolvedValue({
            failed: 2,
            picks: [pickOf(1)],
        })

        await expect(run(briefWindow, false)).rejects.toThrow('incomplete week')
    })

    test('lets a publish failure fail the run', async () => {
        vi.mocked(publish.publishBrief).mockRejectedValue(new Error('denied'))

        await expect(run(briefWindow, false)).rejects.toThrow('denied')
    })
})
