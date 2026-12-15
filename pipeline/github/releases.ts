import { isWithinInterval } from 'date-fns'

import type { Release } from '@/lib/domain/brief'
import type { RepoConfig } from '@/lib/domain/repos'

import { octokit } from './client'

const STABLE_TAG = /^(?:bun-)?v?\d+\.\d+\.\d+$/

export async function fetchReleases(
    config: RepoConfig,
    since: string,
    until: string
): Promise<Release[]> {
    const interval = {
        end: new Date(new Date(until).getTime() - 1),
        start: new Date(since),
    }

    const items = await octokit.paginate(
        octokit.rest.repos.listReleases,
        { owner: config.owner, per_page: 50, repo: config.repo },
        (response, done) => {
            if (predates(response.data, interval.start)) {
                done()
            }

            return response.data
        }
    )

    return items.flatMap(item => {
        const publishedAt = item.published_at

        if (item.draft || item.prerelease || !publishedAt) {
            return []
        }

        if (!STABLE_TAG.test(item.tag_name)) {
            return []
        }

        if (!isWithinInterval(new Date(publishedAt), interval)) {
            return []
        }

        return [
            {
                label: config.label,
                publishedAt,
                tag: item.tag_name,
                url: item.html_url,
            },
        ]
    })
}

function predates(
    page: { published_at: null | string }[],
    start: Date
): boolean {
    const published = page.flatMap(item =>
        item.published_at ? [new Date(item.published_at)] : []
    )

    return published.length > 0 && published.every(date => date < start)
}
