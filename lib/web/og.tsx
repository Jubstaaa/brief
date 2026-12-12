import { ImageResponse } from 'next/og'

import { SITE_NAME } from '@/lib/web/site'

export const OG_SIZE = { height: 630, width: 1200 }

export const HOME_OG_IMAGE_PATH = '/og.png'

export interface OgCardProps {
    footer: string
    subtitle: string
    title: string
}

export function ogImagePath(slug: string, week: string): string {
    return `/${slug}/${week}/og.png`
}

export function renderOgCard({
    footer,
    subtitle,
    title,
}: OgCardProps): ImageResponse {
    return new ImageResponse(
        <div
            style={{
                background: '#131211',
                color: '#eceae5',
                display: 'flex',
                flexDirection: 'column',
                height: '100%',
                justifyContent: 'space-between',
                padding: '80px',
                width: '100%',
            }}>
            <div style={{ color: '#9a948a', display: 'flex', fontSize: 34 }}>
                {SITE_NAME}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
                <div
                    style={{
                        display: 'flex',
                        fontSize: 96,
                        fontWeight: 600,
                    }}>
                    {title}
                </div>
                <div
                    style={{
                        color: '#9a948a',
                        display: 'flex',
                        fontSize: 44,
                    }}>
                    {subtitle}
                </div>
            </div>
            <div style={{ color: '#e08a5f', display: 'flex', fontSize: 38 }}>
                {footer}
            </div>
        </div>,
        OG_SIZE
    )
}
