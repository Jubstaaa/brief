import { renderOgCard } from '@/lib/web/og'
import { SITE_FRAMEWORKS, SITE_URL } from '@/lib/web/site'

export const dynamic = 'force-static'

export function GET() {
    return renderOgCard({
        footer: new URL(SITE_URL).host,
        subtitle: SITE_FRAMEWORKS,
        title: 'Haftalık özet',
    })
}
