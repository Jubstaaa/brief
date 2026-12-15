import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import type { Brief } from '@/lib/domain/brief'

import { toEntry } from './entry'
import { publishBrief } from './publish'

function week(label: string): Brief {
    return {
        commits: [],
        counts: [{ kept: 1, label: 'react', total: 4 }],
        generatedAt: `${label}T07:00:00.000Z`,
        items: [
            {
                action: 'a',
                code: null,
                detail: 'd',
                headline: 'h',
                kind: 'fix',
                pr: 1,
                repo: 'react',
            },
        ],
        model: 'm',
        quiet: false,
        releases: [],
        since: '2026-11-10T06:00:00.000Z',
        skipped: { draft: 0, triage: 0 },
        until: `${label}T06:00:00.000Z`,
        usage: { calls: 1, inputTokens: 1, outputTokens: 1 },
        week: label,
    }
}

const bucket = new Map<string, string>()

beforeEach(() => {
    bucket.clear()

    vi.stubGlobal('Bun', {
        S3Client: class {
            file(key: string) {
                return {
                    exists: async () => bucket.has(key),
                    text: async () => bucket.get(key) ?? '',
                }
            }

            async list({ prefix }: { prefix: string }) {
                return {
                    contents: [...bucket.keys()]
                        .filter(key => key.startsWith(prefix))
                        .map(key => ({ key })),
                }
            }

            async write(key: string, body: string) {
                bucket.set(key, body)
            }
        },
    })
})

afterEach(() => {
    vi.unstubAllGlobals()
})

describe('publishBrief', () => {
    test('writes the week and rebuilds the index newest first', async () => {
        bucket.set('weeks/2026-11-10.json', JSON.stringify(week('2026-11-10')))

        await publishBrief(week('2026-11-17'))

        const index = JSON.parse(bucket.get('index.json') ?? '[]') as {
            week: string
        }[]

        expect(index.map(entry => entry.week)).toEqual([
            '2026-11-17',
            '2026-11-10',
        ])
    })

    test('upserts into an existing index without reading the stored weeks', async () => {
        bucket.set('weeks/2026-11-03.json', '{"corrupt":')
        bucket.set(
            'index.json',
            JSON.stringify([
                toEntry(week('2026-11-10')),
                toEntry(week('2026-11-03')),
            ])
        )

        await publishBrief(week('2026-11-17'))

        const index = JSON.parse(bucket.get('index.json') ?? '[]') as {
            week: string
        }[]

        expect(index.map(entry => entry.week)).toEqual([
            '2026-11-17',
            '2026-11-10',
            '2026-11-03',
        ])
    })

    test('rebuilds the index when the stored one is corrupt', async () => {
        bucket.set('weeks/2026-11-10.json', JSON.stringify(week('2026-11-10')))
        bucket.set('index.json', '[{"week":1}]')

        await publishBrief(week('2026-11-17'))

        const index = JSON.parse(bucket.get('index.json') ?? '[]') as {
            week: string
        }[]

        expect(index.map(entry => entry.week)).toEqual([
            '2026-11-17',
            '2026-11-10',
        ])
    })

    test('refuses to rebuild the index from a corrupt week', async () => {
        bucket.set(
            'weeks/2026-11-10.json',
            JSON.stringify({ ...week('2026-11-10'), week: 'last week' })
        )

        await expect(publishBrief(week('2026-11-17'))).rejects.toThrow(
            'weeks/2026-11-10.json'
        )
        expect(bucket.has('weeks/2026-11-17.json')).toBe(false)
        expect(bucket.has('index.json')).toBe(false)
    })

    test('replaces a week that is published again, even a corrupt copy', async () => {
        bucket.set('weeks/2026-11-17.json', JSON.stringify({ week: 'x' }))
        bucket.set('weeks/2026-11-10.json', JSON.stringify(week('2026-11-10')))

        const again = { ...week('2026-11-17'), model: 'second run' }

        await publishBrief(again)

        const index = JSON.parse(bucket.get('index.json') ?? '[]') as {
            week: string
        }[]

        expect(index.map(entry => entry.week)).toEqual([
            '2026-11-17',
            '2026-11-10',
        ])
        expect(
            (JSON.parse(bucket.get('weeks/2026-11-17.json') ?? '{}') as Brief)
                .model
        ).toBe('second run')
    })

    test.each([
        { draft: 0, triage: 1 },
        { draft: 3, triage: 0 },
    ])(
        'refuses to replace a week with one that skipped more: %o',
        async skipped => {
            const stored = JSON.stringify({
                ...week('2026-11-17'),
                skipped: { draft: 2, triage: 0 },
            })

            bucket.set('weeks/2026-11-17.json', stored)

            await expect(
                publishBrief({ ...week('2026-11-17'), skipped })
            ).rejects.toThrow('refusing to replace it')
            expect([...bucket.entries()]).toEqual([
                ['weeks/2026-11-17.json', stored],
            ])
        }
    )

    test('replaces an incomplete week with a complete one', async () => {
        bucket.set(
            'weeks/2026-11-17.json',
            JSON.stringify({
                ...week('2026-11-17'),
                skipped: { draft: 3, triage: 1 },
            })
        )

        await publishBrief(week('2026-11-17'))

        expect(
            (JSON.parse(bucket.get('weeks/2026-11-17.json') ?? '{}') as Brief)
                .skipped
        ).toEqual({ draft: 0, triage: 0 })
    })

    test('refuses to publish a brief the site would reject', async () => {
        const stored = JSON.stringify(week('2026-11-10'))

        bucket.set('weeks/2026-11-10.json', stored)
        const brief = week('2026-11-17')

        brief.releases = [
            {
                label: 'react',
                publishedAt: '2026-11-12T18:00:00Z',
                tag: 'v19.3.0',
                url: 'http://example.test/v19.3.0',
            },
        ]

        await expect(publishBrief(brief)).rejects.toThrow(
            'weeks/2026-11-17.json'
        )
        expect([...bucket.entries()]).toEqual([
            ['weeks/2026-11-10.json', stored],
        ])
    })

    test('names the key of a stored week that is not valid JSON', async () => {
        bucket.set('weeks/2026-11-10.json', '{"week":')

        await expect(publishBrief(week('2026-11-17'))).rejects.toThrow(
            'weeks/2026-11-10.json: invalid JSON'
        )
        expect([...bucket.keys()]).toEqual(['weeks/2026-11-10.json'])
    })
})
