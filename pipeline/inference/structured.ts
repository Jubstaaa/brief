import type OpenAI from 'openai'
import type { z } from 'zod'

import { zodResponseFormat } from 'openai/helpers/zod'

import { recordUsage, unwrap } from './completion-result'

export interface CompleteOptions<T> {
    maxTokens: number
    model: string
    reasoningEffort?: ReasoningEffort
    schema: z.ZodType<T>
    system: string
    user: string
}

type ReasoningEffort = 'high' | 'low' | 'medium' | 'none'

export async function completeStructuredWith<T>(
    client: OpenAI,
    options: CompleteOptions<T>
): Promise<T> {
    const completion = await client.chat.completions.parse({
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
