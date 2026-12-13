import { setTimeout as sleep } from 'node:timers/promises'
import { describe, expect, test, vi } from 'vitest'

import type { Commit, RepoCommits } from '@/pipeline/github/commits'

import { CONCURRENCY } from './concurrency'
import { triage } from './triage'

const complete = vi.hoisted(() => vi.fn())

vi.mock('@/pipeline/inference/client', () => ({ complete }))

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
            await sleep(5)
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
