import {
    afterEach,
    beforeEach,
    describe,
    expect,
    type MockInstance,
    test,
    vi,
} from 'vitest'
import { z } from 'zod'

import { repoTriageSchema } from '@/pipeline/triage.schema'

import { complete } from './client'
import { DRAFT_MODEL, FALLBACK_MODEL, MAX_REGENERATIONS } from './config'
import { usageTotals } from './usage'

const schema = z.object({ title: z.string() })

const options = {
    maxTokens: 50,
    model: 'kimi-k2.6',
    reasoningEffort: 'none' as const,
    schema,
    structuredOutputs: false,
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
    fetchSpy: MockInstance<typeof fetch>
): Record<string, unknown>[] {
    return fetchSpy.mock.calls.map(
        ([, init]) =>
            JSON.parse(init?.body as string) as Record<string, unknown>
    )
}

let fetchSpy: MockInstance<typeof fetch>

beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, 'fetch')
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

    test('rejects an answer that never matches the schema', async () => {
        fetchSpy.mockImplementation(async () => chatCompletion('{"title":42}'))

        await expect(complete(options)).rejects.toThrow(
            'response did not match schema'
        )
        expect(fetchSpy).toHaveBeenCalledTimes(MAX_REGENERATIONS + 1)
    })

    test('asks again when a triage pick lacks its reason', async () => {
        const pick = { kind: 'fix', pr: 60734, reason: 'r' }

        fetchSpy
            .mockResolvedValueOnce(
                chatCompletion(
                    '{"picks":[{"pr":60734,"kind":"fix","kind_note":"n","pr_note":"OkHttp 5"}]}'
                )
            )
            .mockResolvedValueOnce(
                chatCompletion(JSON.stringify({ picks: [pick] }))
            )
        const before = usageTotals()

        await expect(
            complete({ ...options, schema: repoTriageSchema })
        ).resolves.toEqual({ picks: [pick] })
        expect(usageTotals().calls).toBe(before.calls + 2)
    })

    test('sends the schema to a model with structured outputs', async () => {
        fetchSpy.mockResolvedValue(chatCompletion('{"picks":[]}'))

        await complete({
            ...options,
            schema: repoTriageSchema,
            structuredOutputs: true,
        })

        expect(sentBodies(fetchSpy)[0]?.response_format).toMatchObject({
            json_schema: {
                schema: {
                    properties: {
                        picks: {
                            items: { required: ['kind', 'pr', 'reason'] },
                        },
                    },
                },
                strict: true,
            },
            type: 'json_schema',
        })
    })

    test('drops the reasoning effort when a model rejects it', async () => {
        fetchSpy
            .mockResolvedValueOnce(
                Response.json(
                    {
                        error: {
                            message:
                                'none reasoning effort is not supported by qwen3.8-max model',
                        },
                    },
                    { status: 400 }
                )
            )
            .mockResolvedValueOnce(chatCompletion('{"title":"routed"}'))

        await expect(
            complete({ ...options, structuredOutputs: true })
        ).resolves.toEqual({ title: 'routed' })

        const [, fallback] = sentBodies(fetchSpy)

        expect(fallback?.model).toBe(FALLBACK_MODEL)
        expect(fallback).not.toHaveProperty('reasoning_effort')
        expect(fallback?.response_format).toEqual({ type: 'json_object' })
    })

    test('drafts with a fixed model, because a router may pick one that rejects the effort', () => {
        expect(DRAFT_MODEL).not.toMatch(/router/)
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
