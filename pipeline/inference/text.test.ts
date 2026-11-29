import { describe, expect, test } from 'bun:test'
import { z } from 'zod'

import type { Sent } from './fake-openai'

import { clientReplying } from './fake-openai'
import { completeFromTextWith } from './text'

const schema = z.object({ title: z.string() })

const options = {
    maxTokens: 50,
    model: 'kimi-k2.6',
    schema,
    system: 's',
    user: 'u',
}

describe('completeFromTextWith', () => {
    test('sends no response_format and parses fenced JSON from the text', async () => {
        const sent: Sent[] = []
        const client = clientReplying(
            { content: 'Sure:\n```json\n{"title":"hi"}\n```', finish: 'stop' },
            sent
        )

        await expect(completeFromTextWith(client, options)).resolves.toEqual({
            title: 'hi',
        })
        expect(sent[0]?.body).not.toHaveProperty('response_format')
    })

    test('rejects an empty answer with the finish reason', async () => {
        const client = clientReplying({ content: '', finish: 'length' })

        await expect(completeFromTextWith(client, options)).rejects.toThrow(
            'kimi-k2.6 returned no content (finish_reason: length'
        )
    })

    test('rejects a payload that violates the schema', async () => {
        const client = clientReplying({
            content: '{"title":3}',
            finish: 'stop',
        })

        await expect(completeFromTextWith(client, options)).rejects.toThrow(
            'kimi-k2.6 schema mismatch'
        )
    })
})
