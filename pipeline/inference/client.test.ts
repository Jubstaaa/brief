import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { z } from 'zod'

import { complete } from './client'

const schema = z.object({
    note: z.object({ lang: z.string() }).nullable(),
    title: z.string(),
})

const realFetch = globalThis.fetch
let requests: { body: Record<string, unknown>; url: string }[] = []
let reply: { content: null | string; finish: string; refusal?: string } = {
    content: '',
    finish: 'stop',
}

function respond(): Response {
    return Response.json({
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
        usage: { completion_tokens: 4, prompt_tokens: 6, total_tokens: 10 },
    })
}

const options = {
    maxTokens: 50,
    model: 'glm-5.3-flash',
    schema,
    system: 's',
    user: 'u',
}

beforeAll(() => {
    process.env.DO_INFERENCE_API_KEY = 'test-key'
    globalThis.fetch = Object.assign(
        (input: Request | string | URL, init?: RequestInit) => {
            const url =
                typeof input === 'string'
                    ? input
                    : input instanceof URL
                      ? input.href
                      : input.url
            requests.push({
                body: JSON.parse(String(init?.body ?? '{}')) as Record<
                    string,
                    unknown
                >,
                url,
            })
            return Promise.resolve(respond())
        },
        { preconnect: realFetch.preconnect }
    )
})

afterAll(() => {
    globalThis.fetch = realFetch
})

describe('complete', () => {
    test('sends a json_schema response_format and returns the parsed payload', async () => {
        requests = []
        reply = {
            content: JSON.stringify({ note: null, title: 'hello' }),
            finish: 'stop',
        }

        await expect(complete(options)).resolves.toEqual({
            note: null,
            title: 'hello',
        })

        const [request] = requests
        const format = request?.body.response_format as {
            json_schema: { name: string; schema: { required: string[] } }
            type: string
        }
        expect(request?.url).toContain('/chat/completions')
        expect(format.type).toBe('json_schema')
        expect(format.json_schema.name).toBe('response')
        expect(format.json_schema.schema.required).toEqual(['note', 'title'])
        expect(request?.body.max_completion_tokens).toBe(50)
    })

    test('rejects a refusal with the finish reason', async () => {
        reply = { content: null, finish: 'stop', refusal: 'cannot help' }

        await expect(complete(options)).rejects.toThrow(
            'glm-5.3-flash returned no parsable content (finish_reason: stop'
        )
    })

    test('rejects truncated JSON cut off by the token budget', async () => {
        reply = { content: '{"title":"hel', finish: 'length' }

        await expect(complete(options)).rejects.toThrow()
    })

    test('rejects a payload that violates the schema', async () => {
        reply = { content: '{"title":3,"note":null}', finish: 'stop' }

        await expect(complete(options)).rejects.toThrow()
    })
})
