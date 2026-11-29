import type { MetadataRoute } from 'next'

import { SITE_URL } from '@/lib/web/site'

export const dynamic = 'force-static'

export default function robots(): MetadataRoute.Robots {
    return {
        rules: [{ allow: '/', userAgent: '*' }],
        sitemap: [`${SITE_URL}/sitemap.xml`, `${SITE_URL}/feed.xml`],
    }
}
