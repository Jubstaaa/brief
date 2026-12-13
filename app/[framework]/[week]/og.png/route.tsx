import { findRepoBySlug } from '@/lib/domain/repos'
import { formatRange } from '@/lib/domain/window'
import { readBrief, readWeekParams } from '@/lib/web/archive'
import { renderOgCard } from '@/lib/web/og'

export const dynamic = 'force-static'

export const dynamicParams = false

export function generateStaticParams() {
    return readWeekParams()
}

export async function GET(
    _request: Request,
    { params }: { params: Promise<{ framework: string; week: string }> }
) {
    const { framework, week } = await params
    const config = findRepoBySlug(framework)

    if (!config) {
        return new Response('Not found', { status: 404 })
    }

    const brief = await readBrief(week)

    const count = brief.items.filter(item => item.repo === config.label).length

    return renderOgCard({
        footer: `${count} madde`,
        subtitle: formatRange(brief.since, brief.until),
        title: config.title,
    })
}
