import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import { z } from 'zod'

import { complete } from './client'
import { FALLBACK_MODEL } from './config'
import { usageTotals } from './usage'

const schema = z.object({ title: z.string() })

const options = {
    maxTokens: 50,
    model: 'kimi-k2.6',
    reasoningEffort: 'none' as const,
    schema,
    system: 's',
    user: 'u',
}

function chatCompletion(content: string): Response {
    return Response.json({
        choices: [
            {
                finish_reason: 'stop',
                index: 0,
                message: { content, role: 'assistant' },
            },
        ],
        created: 1,
        id: 'x',
        model: 'resolved-model',
        object: 'chat.completion',
        usage: { completion_tokens: 4, prompt_tokens: 6, total_tokens: 10 },
    })
}

function notFound(): Response {
    return Response.json(
        { error: { message: 'model not found' } },
        { status: 404 }
    )
}

function sentBodies(
    fetchSpy: ReturnType<typeof spyOn<typeof globalThis, 'fetch'>>
): Record<string, unknown>[] {
    return fetchSpy.mock.calls.map(
        ([, init]) =>
            JSON.parse(init?.body as string) as Record<string, unknown>
    )
}

let fetchSpy: ReturnType<typeof spyOn<typeof globalThis, 'fetch'>>

beforeEach(() => {
    process.env.DO_INFERENCE_API_KEY = 'test-key'
    fetchSpy = spyOn(globalThis, 'fetch')
})

afterEach(() => {
    fetchSpy.mockRestore()
})

describe('complete', () => {
    test('returns the answer validated against the schema', async () => {
        fetchSpy.mockResolvedValue(chatCompletion('{"title":"hello"}'))

        await expect(complete(options)).resolves.toEqual({ title: 'hello' })

        const [body] = sentBodies(fetchSpy)
        expect(body?.model).toBe('kimi-k2.6')
        expect(body?.reasoning_effort).toBe('none')
    })

    test('strips markdown fences around the JSON', async () => {
        fetchSpy.mockResolvedValue(
            chatCompletion('```json\n{"title":"fenced"}\n```')
        )

        await expect(complete(options)).resolves.toEqual({ title: 'fenced' })
    })

    test('rejects an answer that does not match the schema', async () => {
        fetchSpy.mockResolvedValue(chatCompletion('{"title":42}'))

        await expect(complete(options)).rejects.toThrow()
    })

    test('counts the tokens of every call', async () => {
        fetchSpy.mockResolvedValue(chatCompletion('{"title":"t"}'))
        const before = usageTotals()

        await complete(options)

        const after = usageTotals()
        expect(after.calls).toBe(before.calls + 1)
        expect(after.inputTokens).toBe(before.inputTokens + 6)
        expect(after.outputTokens).toBe(before.outputTokens + 4)
    })

    test('falls back once to the router when the model is gone', async () => {
        fetchSpy
            .mockResolvedValueOnce(notFound())
            .mockResolvedValueOnce(chatCompletion('{"title":"routed"}'))

        await expect(complete(options)).resolves.toEqual({ title: 'routed' })

        expect(sentBodies(fetchSpy).map(body => body.model)).toEqual([
            'kimi-k2.6',
            FALLBACK_MODEL,
        ])
    })

    test('does not retry a 404 from the fallback model itself', async () => {
        fetchSpy.mockResolvedValue(notFound())

        await expect(
            complete({ ...options, model: FALLBACK_MODEL })
        ).rejects.toThrow('model not found')
        expect(fetchSpy).toHaveBeenCalledTimes(1)
    })

    test('retries a server error with the same model through the SDK', async () => {
        fetchSpy
            .mockResolvedValueOnce(
                Response.json({ error: { message: 'busy' } }, { status: 503 })
            )
            .mockResolvedValueOnce(chatCompletion('{"title":"again"}'))

        await expect(complete(options)).resolves.toEqual({ title: 'again' })
        expect(sentBodies(fetchSpy).map(body => body.model)).toEqual([
            'kimi-k2.6',
            'kimi-k2.6',
        ])
    })
})
