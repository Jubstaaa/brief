import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test } from 'vitest'

import type { BriefItem } from '@/lib/domain/brief'

import WeekItem from './week-item'

function item(snippet: string, headline = 'headline'): BriefItem {
    return {
        action: 'nothing to do',
        code: { lang: 'md', snippet },
        detail: 'detail',
        headline,
        kind: 'fix',
        pr: 1,
        repo: 'react',
    }
}

describe('WeekItem', () => {
    test('keeps a snippet that contains a code fence inside one code block', () => {
        const html = renderToStaticMarkup(
            <WeekItem
                item={item('```\n# not a heading\n[x](https://evil.test)')}
                ordinal={1}
            />
        )

        expect(html).not.toContain('<h1')
        expect(html).not.toContain('href="https://evil.test"')
        expect(html.match(/<pre>/g)).toHaveLength(1)
    })

    test('renders inline markdown in the headline instead of literal marks', () => {
        const html = renderToStaticMarkup(
            <WeekItem
                item={item('x', "`output: 'export'` ile **artık** çalışıyor")}
                ordinal={1}
            />
        )
        const headline = /<h2[^>]*>(.*?)<\/h2>/.exec(html)?.[1]

        expect(headline).toBe(
            '<code>output: &#x27;export&#x27;</code> ile <strong>artık</strong> çalışıyor'
        )
    })
})
