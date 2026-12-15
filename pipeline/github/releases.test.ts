import { describe, expect, test, vi } from 'vitest'

import { findRepo } from '@/lib/domain/repos'

import { fetchReleases } from './releases'

const paginate = vi.hoisted(() => vi.fn())

vi.mock('./client', () => ({
    octokit: { paginate, rest: { repos: { listReleases: {} } } },
}))

type Release = ReturnType<typeof release>

function servePages(...pages: Release[][]) {
    let served = 0

    paginate.mockImplementation(
        async (
            _route: unknown,
            _params: unknown,
            map: (response: { data: Release[] }, done: () => void) => Release[]
        ) => {
            const items: Release[] = []

            for (const page of pages) {
                served += 1
                const done = vi.fn()

                items.push(...map({ data: page }, done))

                if (done.mock.calls.length) {
                    break
                }
            }

            return items
        }
    )

    return () => served
}

const SINCE = '2026-11-10T06:00:00.000Z'
const UNTIL = '2026-11-17T06:00:00.000Z'

function react() {
    const config = findRepo('react')

    if (!config) {
        throw new Error('react is not configured')
    }

    return config
}

function release(
    tag: string,
    publishedAt: null | string,
    flags: { draft?: boolean; prerelease?: boolean } = {}
) {
    return {
        draft: flags.draft ?? false,
        html_url: `https://github.com/facebook/react/releases/tag/${tag}`,
        prerelease: flags.prerelease ?? false,
        published_at: publishedAt,
        tag_name: tag,
    }
}

describe('fetchReleases', () => {
    test('keeps stable releases published inside the window', async () => {
        servePages([
            release('v19.2.10', '2026-11-10T06:00:00.000Z'),
            release('v19.3.0', '2026-11-12T18:00:00Z'),
            release('v19.3.1', '2026-11-17T06:00:00Z'),
            release('v19.2.9', '2026-11-09T18:00:00Z'),
            release('v19.4.0-rc.0', '2026-11-12T18:00:00Z'),
            release('v19.4.0', '2026-11-12T18:00:00Z', { prerelease: true }),
            release('v19.5.0', '2026-11-12T18:00:00Z', { draft: true }),
            release('v19.6.0', null),
        ])

        expect(await fetchReleases(react(), SINCE, UNTIL)).toEqual([
            {
                label: 'react',
                publishedAt: '2026-11-10T06:00:00.000Z',
                tag: 'v19.2.10',
                url: 'https://github.com/facebook/react/releases/tag/v19.2.10',
            },
            {
                label: 'react',
                publishedAt: '2026-11-12T18:00:00Z',
                tag: 'v19.3.0',
                url: 'https://github.com/facebook/react/releases/tag/v19.3.0',
            },
        ])
    })

    test('reads the prefixed tags of Bun and skips other prefixes', async () => {
        servePages([
            release('bun-v1.4.5', '2026-11-12T18:00:00Z'),
            release('vscode-typescript/v1.0.2', '2026-11-12T18:00:00Z'),
            release('@hono/deno@1.0.5', '2026-11-12T18:00:00Z'),
        ])

        const releases = await fetchReleases(react(), SINCE, UNTIL)

        expect(releases.map(item => item.tag)).toEqual(['bun-v1.4.5'])
    })

    test('stops paging after a page published entirely before the window', async () => {
        const pagesServed = servePages(
            [release('v19.3.0', '2026-11-12T18:00:00Z')],
            [release('v19.5.0', null, { draft: true })],
            [release('v19.2.0', '2026-11-01T18:00:00Z')],
            [release('v19.1.0', '2026-10-01T18:00:00Z')]
        )

        const releases = await fetchReleases(react(), SINCE, UNTIL)

        expect(releases.map(item => item.tag)).toEqual(['v19.3.0'])
        expect(pagesServed()).toBe(3)
    })
})
