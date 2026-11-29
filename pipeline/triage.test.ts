import {
    afterAll,
    beforeAll,
    describe,
    expect,
    mock,
    spyOn,
    test,
} from 'bun:test'

import type { Commit, RepoCommits } from '@/pipeline/github/commits'

import * as client from '@/pipeline/inference/client'

const complete = mock()
const spy = spyOn(client, 'complete')

beforeAll(() => {
    spy.mockImplementation(complete)
})

afterAll(() => {
    spy.mockRestore()
})

const { triage } = await import('./triage')
const { CONCURRENCY } = await import('./concurrency')

function repo(label: string, titles: string[]): RepoCommits {
    const kept: Commit[] = titles.map(title => ({
        prNumber: 1,
        sha: title,
        title,
        url: `https://example.test/${title}`,
    }))

    return { dropped: 0, kept, label, total: kept.length }
}

describe('triage', () => {
    test('throws instead of returning empty when every call fails', async () => {
        complete.mockRejectedValue(new Error('403 status code (no body)'))

        await expect(
            triage([repo('react', ['a']), repo('expo', ['b'])])
        ).rejects.toThrow('triage failed for 2 of 2 repos')
    })

    test('keeps going when one repo fails but another picks', async () => {
        complete
            .mockRejectedValueOnce(new Error('403 status code (no body)'))
            .mockResolvedValueOnce({
                picks: [{ kind: 'fix', pr: 1, reason: 'relevant' }],
            })

        const result = await triage([repo('react', ['a']), repo('expo', ['b'])])

        expect(result.picks).toEqual([
            { kind: 'fix', pr: 1, reason: 'relevant', repo: 'expo' },
        ])
    })

    test('returns no picks for a genuinely quiet window', async () => {
        const result = await triage([repo('react', []), repo('expo', [])])

        expect(result.picks).toHaveLength(0)
    })

    test('never triages more than CONCURRENCY repos at once', async () => {
        let running = 0
        let peak = 0
        complete.mockImplementation(async () => {
            running += 1
            peak = Math.max(peak, running)
            await Bun.sleep(5)
            running -= 1
            return { picks: [] }
        })
        const repos = Array.from({ length: CONCURRENCY * 2 }, (_, i) =>
            repo(`r${i}`, ['a'])
        )

        await triage(repos)

        expect(peak).toBe(CONCURRENCY)
    })
})
