import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test } from 'vitest'

import Prose, { InlineProse } from './prose'

describe('Prose', () => {
    test.each([
        ['github.com', 'https://github.com/facebook/react/pull/1'],
        ['npmjs.com', 'https://www.npmjs.com/package/react'],
    ])('keeps a link to %s', (_, url) => {
        expect(
            renderToStaticMarkup(<Prose content={`[source](${url})`} />)
        ).toContain(`<a href="${url}">source</a>`)
    })

    test.each([
        ['another host', '[guide](https://evil.test/migrate)'],
        ['a bare url', 'see https://evil.test/migrate'],
        ['plain http', '[guide](http://github.com/migrate)'],
        ['a lookalike host', '[guide](https://github.com.evil.test/migrate)'],
        ['protocol-relative', '[guide](//github.com/migrate)'],
        ['javascript', '[guide](javascript:alert(1))'],
        ['relative', '[guide](/docs)'],
    ])('unwraps a link to %s into its text', (_, content) => {
        const html = renderToStaticMarkup(<Prose content={content} />)

        expect(html).not.toMatch(/<a|href=/)
        expect(html).toMatch(/guide|evil\.test/)
    })

    test('drops images', () => {
        expect(
            renderToStaticMarkup(
                <Prose content="![guide](https://github.com/a.png)" />
            )
        ).not.toMatch(/<img|src=/)
    })

    test('renders raw HTML as text', () => {
        const html = renderToStaticMarkup(
            <Prose content={'<script>alert(1)</script> <Text> bileşeni'} />
        )

        expect(html).not.toContain('<script')
        expect(html).toContain('&lt;Text&gt; bileşeni')
    })

    test('unwraps headings and tables the prompt does not allow', () => {
        const html = renderToStaticMarkup(
            <Prose content={'# Başlık\n\n| a |\n| - |\n| b |'} />
        )

        expect(html).not.toMatch(/<h1|<table/)
        expect(html).toContain('Başlık')
    })

    test('keeps inline code, emphasis and lists', () => {
        const html = renderToStaticMarkup(
            <Prose content={'**`useId`** ve *yeni*\n\n- bir'} />
        )

        expect(html).toContain('<strong><code>useId</code></strong>')
        expect(html).toContain('<em>yeni</em>')
        expect(html).toContain('<li>bir</li>')
    })
})

describe('InlineProse', () => {
    test('renders inline code, bold and emphasis without a paragraph', () => {
        expect(
            renderToStaticMarkup(
                <InlineProse content="Artık `onToggle` içinde **event** *okunuyor*" />
            )
        ).toBe(
            'Artık <code>onToggle</code> içinde <strong>event</strong> <em>okunuyor</em>'
        )
    })

    test('unwraps links and drops images', () => {
        expect(
            renderToStaticMarkup(
                <InlineProse content="[kaynak](https://github.com/x) ![x](https://github.com/a.png)" />
            )
        ).toBe('kaynak ')
    })
})
