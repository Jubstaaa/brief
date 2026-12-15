import pLimit from 'p-limit'

import {
    type ArchiveEntry,
    archiveSchema,
    type Brief,
    briefSchema,
    parseStored,
    parseStoredJson,
} from '@/lib/domain/brief'
import {
    INDEX_KEY,
    SPACES_BUCKET,
    SPACES_ENDPOINT,
    SPACES_REGION,
    WEEK_KEY_PREFIX,
} from '@/lib/domain/spaces'
import { env } from '@/lib/env'

import { CONCURRENCY } from './concurrency'
import { toEntry } from './entry'

function client(): Bun.S3Client {
    const { SPACES_KEY: accessKeyId, SPACES_SECRET: secretAccessKey } = env

    if (!accessKeyId || !secretAccessKey) {
        throw new Error('SPACES_KEY and SPACES_SECRET must be set to publish')
    }

    return new Bun.S3Client({
        accessKeyId,
        bucket: SPACES_BUCKET,
        endpoint: SPACES_ENDPOINT,
        region: SPACES_REGION,
        secretAccessKey,
    })
}

const PUBLIC_JSON = { acl: 'public-read', type: 'application/json' } as const

export async function publishBrief(brief: Brief): Promise<void> {
    const spaces = client()
    const key = weekKey(brief.week)
    const checked = parseStored(briefSchema, key, brief)

    await assertNotWorse(spaces, key, checked)

    const index = await upsertIndex(spaces, key, toEntry(checked))

    await spaces.write(
        key,
        `${JSON.stringify(checked, null, 2)}\n`,
        PUBLIC_JSON
    )
    await spaces.write(
        INDEX_KEY,
        `${JSON.stringify(index, null, 2)}\n`,
        PUBLIC_JSON
    )
}

async function assertNotWorse(
    spaces: Bun.S3Client,
    key: string,
    { skipped }: Brief
): Promise<void> {
    const file = spaces.file(key)

    if (!(await file.exists())) {
        return
    }

    const stored = briefSchema.safeParse(
        parseJsonOrUndefined(await file.text())
    ).data?.skipped

    if (
        stored &&
        (skipped.triage > stored.triage || skipped.draft > stored.draft)
    ) {
        throw new Error(
            `${key} is already published with ${stored.triage} projects and ${stored.draft} items skipped: refusing to replace it with ${skipped.triage} and ${skipped.draft}`
        )
    }
}

function parseJsonOrUndefined(text: string): unknown {
    try {
        return JSON.parse(text)
    } catch {
        return undefined
    }
}

async function readIndex(
    spaces: Bun.S3Client
): Promise<ArchiveEntry[] | undefined> {
    const text = await spaces
        .file(INDEX_KEY)
        .text()
        .catch(() => '')
    const parsed = archiveSchema.safeParse(parseJsonOrUndefined(text))

    return parsed.success ? parsed.data : undefined
}

async function rebuildEntries(
    spaces: Bun.S3Client,
    currentKey: string
): Promise<ArchiveEntry[]> {
    const listed = await spaces.list({ prefix: WEEK_KEY_PREFIX })
    const storedKeys = (listed.contents ?? [])
        .map(object => object.key)
        .filter(stored => stored.endsWith('.json') && stored !== currentKey)

    const limit = pLimit(CONCURRENCY)
    const stored = await Promise.all(
        storedKeys.map(storedKey =>
            limit(async () =>
                parseStoredJson(
                    briefSchema,
                    storedKey,
                    await spaces.file(storedKey).text()
                )
            )
        )
    )

    return stored.map(toEntry)
}

async function upsertIndex(
    spaces: Bun.S3Client,
    key: string,
    entry: ArchiveEntry
): Promise<ArchiveEntry[]> {
    const existing = await readIndex(spaces)
    const others =
        existing?.filter(item => item.week !== entry.week) ??
        (await rebuildEntries(spaces, key))

    return [entry, ...others].sort((a, b) => b.week.localeCompare(a.week))
}

function weekKey(week: string): string {
    return `${WEEK_KEY_PREFIX}${week}.json`
}
