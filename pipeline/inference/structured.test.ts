import { describe, expect, test } from 'bun:test'
import OpenAI from 'openai'
import { z } from 'zod'

import { completeWith } from './structured'

const schema = z.object({
    note: z.object({ lang: z.string() }).nullable(),
    title: z.string(),
})

interface Reply {
    content: null | string
    finish: string
    refusal?: string
}

interface Sent {
    body: Record<string, unknown>
    url: string
}

function clientReplying(reply: Reply, sent: Sent[] = []): OpenAI {
    const fakeFetch = (input: Request | string | URL, init?: RequestInit) => {
        const url = input instanceof Request ? input.url : String(input)
        sent.push({
            body: JSON.parse(init?.body as string) as Record<string, unknown>,
            url,
        })

        return Promise.resolve(
            Response.json({
                choices: [
                    {
                        finish_reason: reply.finish,
                        index: 0,
                        message: {
                            content: reply.content,
                            refusal: reply.refusal ?? null,
                            role: 'assistant',
                        },
                    },
                ],
                created: 1,
                id: 'x',
                model: 'm',
                object: 'chat.completion',
                usage: {
                    completion_tokens: 4,
                    prompt_tokens: 6,
                    total_tokens: 10,
                },
            })
        )
    }

    return new OpenAI({
        apiKey: 'test-key',
        baseURL: 'https://inference.example/v1',
        fetch: fakeFetch,
        maxRetries: 0,
    })
}

const options = {
    maxTokens: 50,
    model: 'glm-5.3-flash',
    schema,
    system: 's',
    user: 'u',
}

describe('completeWith', () => {
    test('sends a json_schema response_format and returns the parsed payload', async () => {
        const sent: Sent[] = []
        const client = clientReplying(
            {
                content: JSON.stringify({ note: null, title: 'hello' }),
                finish: 'stop',
            },
            sent
        )

        await expect(completeWith(client, options)).resolves.toEqual({
            note: null,
            title: 'hello',
        })

        const [request] = sent
        const format = request?.body.response_format as {
            json_schema: { name: string; schema: { required: string[] } }
            type: string
        }
        expect(request?.url).toBe(
            'https://inference.example/v1/chat/completions'
        )
        expect(format.type).toBe('json_schema')
        expect(format.json_schema.name).toBe('response')
        expect(format.json_schema.schema.required).toEqual(['note', 'title'])
        expect(request?.body.max_completion_tokens).toBe(50)
    })

    test('rejects a refusal with the finish reason', async () => {
        const client = clientReplying({
            content: null,
            finish: 'stop',
            refusal: 'cannot help',
        })

        await expect(completeWith(client, options)).rejects.toThrow(
            'glm-5.3-flash returned no parsable content (finish_reason: stop'
        )
    })

    test('rejects truncated JSON cut off by the token budget', async () => {
        const client = clientReplying({
            content: '{"title":"hel',
            finish: 'length',
        })

        await expect(completeWith(client, options)).rejects.toThrow()
    })

    test('rejects a payload that violates the schema', async () => {
        const client = clientReplying({
            content: '{"title":3,"note":null}',
            finish: 'stop',
        })

        await expect(completeWith(client, options)).rejects.toThrow()
    })
})
