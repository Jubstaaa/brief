const NOISE_PATTERNS: RegExp[] = [
    /^v?\d+\.\d+\.\d+(-\w+\.\d+)?$/,
    /^(chore|docs?|test|ci|build|style|revert)(\([^)]*\))?!?:/i,
    /^\[(test|docs?|ci)\]/i,
    /dependabot/i,
    /^Update .*\.(md|mdx|txt|json)$/i,
    /^Upgrade React from /i,
    /\bunflake\b/i,
    /\bbump .*\bversion\b/i,
    /^Merge (branch|commit|pull request|remote-tracking branch) /i,
    /\btypo\b/i,
]

interface FilterableCommit {
    prNumber: null | number
    title: string
}

export function filterCommits<T extends FilterableCommit>(
    commits: T[],
    extra: RegExp[] = []
): {
    dropped: number
    kept: T[]
} {
    const seen = new Set<number>()
    const kept: T[] = []

    for (const commit of commits) {
        if (isNoise(commit.title, extra)) {
            continue
        }

        if (commit.prNumber !== null) {
            if (seen.has(commit.prNumber)) {
                continue
            }

            seen.add(commit.prNumber)
        }

        kept.push(commit)
    }

    return { dropped: commits.length - kept.length, kept }
}

export function isNoise(title: string, extra: RegExp[] = []): boolean {
    return [...NOISE_PATTERNS, ...extra].some(pattern => pattern.test(title))
}
