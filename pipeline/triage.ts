import { consola } from 'consola'
import pLimit from 'p-limit'

import type { RepoCommits } from '@/pipeline/github/commits'

import { findRepo } from '@/lib/domain/repos'
import { completeStructured } from '@/pipeline/inference/client'
import {
    TRIAGE_MAX_TOKENS,
    TRIAGE_MODEL,
    TRIAGE_REASONING_EFFORT,
} from '@/pipeline/inference/config'
import {
    TRIAGE_SYSTEM,
    triageUser,
} from '@/pipeline/inference/prompts/triage.prompt'

import { CONCURRENCY } from './concurrency'
import { repoTriageSchema, type Triage } from './triage.schema'

const EMPTY: Triage = { failed: 0, picks: [] }

export async function triage(repos: RepoCommits[]): Promise<Triage> {
    let failures = 0
    const limit = pLimit(CONCURRENCY)

    const results = await Promise.all(
        repos.map(repo =>
            limit(() => triageRepo(repo)).catch((error: unknown) => {
                failures += 1
                consola.warn(`triage failed for ${repo.label}, skipping`, error)
                return EMPTY
            })
        )
    )

    const picks = results.flatMap(result => result.picks)

    if (!picks.length && failures) {
        throw new Error(
            `triage failed for ${failures} of ${repos.length} repos and produced no picks`
        )
    }

    return { failed: failures, picks }
}

async function triageRepo(repo: RepoCommits): Promise<Triage> {
    if (!repo.kept.length) return EMPTY

    const framework = findRepo(repo.label)?.title ?? repo.label

    const result = await completeStructured({
        maxTokens: TRIAGE_MAX_TOKENS,
        model: TRIAGE_MODEL,
        reasoningEffort: TRIAGE_REASONING_EFFORT,
        schema: repoTriageSchema,
        system: TRIAGE_SYSTEM,
        user: triageUser(repo, framework),
    })

    return {
        failed: 0,
        picks: result.picks.map(pick => ({ ...pick, repo: repo.label })),
    }
}
