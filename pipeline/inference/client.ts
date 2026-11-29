import type { z } from 'zod'

import OpenAI from 'openai'
import { zodResponseFormat } from 'openai/helpers/zod'

import { recordUsage, unwrap } from './completion-result'
import { INFERENCE_BASE_URL, MAX_RETRIES, REQUEST_TIMEOUT_MS } from './config'

export type ReasoningEffort = 'high' | 'low' | 'medium' | 'none'

let cached: OpenAI | undefined

export async function complete<T>(options: {
    maxTokens: number
    model: string
    reasoningEffort?: ReasoningEffort
    schema: z.ZodType<T>
    system: string
    user: string
}): Promise<T> {
    const completion = await client().chat.completions.parse({
        max_completion_tokens: options.maxTokens,
        messages: [
            { content: options.system, role: 'system' },
            { content: options.user, role: 'user' },
        ],
        model: options.model,
        response_format: zodResponseFormat(options.schema, 'response'),
        ...(options.reasoningEffort
            ? { reasoning_effort: options.reasoningEffort }
            : {}),
    })

    recordUsage(completion.usage)

    return unwrap(completion, options.model)
}

function client(): OpenAI {
    if (!cached) {
        const apiKey = process.env.DO_INFERENCE_API_KEY

        if (!apiKey) throw new Error('DO_INFERENCE_API_KEY is not set')

        cached = new OpenAI({
            apiKey,
            baseURL: INFERENCE_BASE_URL,
            maxRetries: MAX_RETRIES,
            timeout: REQUEST_TIMEOUT_MS,
        })
    }

    return cached
}
