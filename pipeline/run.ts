import { consola } from 'consola'
import pLimit from 'p-limit'

import type { Brief, BriefItem, BriefUsage } from '@/lib/domain/brief'
import type { BriefWindow } from '@/lib/domain/window'
import type { RepoCommits } from '@/pipeline/github/commits'

import { REPOS } from '@/lib/domain/repos'
import { fetchCommits } from '@/pipeline/github/commits'
import { fetchReleases } from '@/pipeline/github/releases'
import { usageTotals } from '@/pipeline/inference/completion-result'
import {
    DRAFT_MODEL,
    INPUT_USD_PER_MTOK,
    OUTPUT_USD_PER_MTOK,
    TRIAGE_MODEL,
} from '@/pipeline/inference/config'

import { CONCURRENCY } from './concurrency'
import { draft } from './draft'
import { enrich } from './enrich'
import { publishBrief } from './publish'
import { triage } from './triage'

const NO_ITEMS: BriefItem[] = []

export async function run(window: BriefWindow, dryRun: boolean): Promise<void> {
    consola.info(
        `window ${window.since} -> ${window.until} (week ${window.week})`
    )

    const repos = await collectCommits(window)

    if (dryRun) {
        reportDryRun(repos)
        return
    }

    const limit = pLimit(CONCURRENCY)
    const releases = (
        await Promise.all(
            REPOS.map(config =>
                limit(() => fetchReleases(config, window.since, window.until))
            )
        )
    ).flat()
    consola.info(`releases in window: ${releases.length || 'none'}`)

    const brief = assemble(window, repos, releases, await summarise(repos))

    await publishBrief(brief)
    const { calls, costUsd, inputTokens, outputTokens } = brief.usage
    consola.info(
        `inference: ${calls} calls, ${inputTokens} in / ${outputTokens} out` +
            (costUsd === undefined ? '' : `, ~$${costUsd.toFixed(4)}`)
    )
    consola.success(
        `published ${brief.week} to Spaces — run \`bun run build\` to render the site`
    )
}

function assemble(
    window: BriefWindow,
    repos: RepoCommits[],
    releases: Brief['releases'],
    written: BriefItem[]
): Brief {
    return {
        commits: repos.flatMap(repo =>
            repo.kept.map(commit => ({
                repo: repo.label,
                title: commit.title,
                url: commit.url,
            }))
        ),
        counts: repos.map(repo => ({
            kept: repo.kept.length,
            label: repo.label,
            total: repo.total,
        })),
        generatedAt: new Date().toISOString(),
        items: written,
        model: `${TRIAGE_MODEL} + ${DRAFT_MODEL}`,
        quiet: written.length === 0,
        releases,
        since: window.since,
        until: window.until,
        usage: buildUsage(),
        week: window.week,
    }
}

function buildUsage(): BriefUsage {
    const totals = usageTotals()

    if (INPUT_USD_PER_MTOK === undefined || OUTPUT_USD_PER_MTOK === undefined) {
        return totals
    }

    return {
        ...totals,
        costUsd:
            (totals.inputTokens * INPUT_USD_PER_MTOK +
                totals.outputTokens * OUTPUT_USD_PER_MTOK) /
            1_000_000,
    }
}

async function collectCommits(window: BriefWindow): Promise<RepoCommits[]> {
    const repos: RepoCommits[] = []

    for (const config of REPOS) {
        const result = await fetchCommits(config, window.since, window.until)
        consola.info(
            `${result.label}: ${result.total} commits, ${result.kept.length} kept, ${result.dropped} dropped`
        )
        repos.push(result)
    }

    return repos
}

function reportDryRun(repos: RepoCommits[]): void {
    for (const repo of repos) {
        consola.box(
            `${repo.label} — ${repo.kept.length} kept of ${repo.total}\n\n` +
                repo.kept
                    .map(
                        commit =>
                            `${String(commit.prNumber ?? '-').padStart(6)}  ${commit.title}`
                    )
                    .join('\n')
        )
    }
}

async function summarise(repos: RepoCommits[]): Promise<BriefItem[]> {
    const kept = repos.reduce((total, repo) => total + repo.kept.length, 0)

    if (kept === 0) return NO_ITEMS

    consola.start('triaging')
    const triaged = await triage(repos)
    consola.success(`picked ${triaged.picks.length} relevant changes`)

    consola.start('fetching pull request detail')
    const details = await enrich(triaged, repos)
    consola.success(`fetched ${details.length} pull requests`)

    consola.start('writing')
    const written = await draft(triaged, details)
    consola.success(`wrote ${written.length} items`)

    return written
}
