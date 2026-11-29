import type OpenAI from 'openai'

import { z } from 'zod'

import type { CompleteOptions } from './structured'

import { recordUsage } from './completion-result'
import { extractJson } from './extract-json'

export async function completeFromTextWith<T>(
    client: OpenAI,
    options: CompleteOptions<T>
): Promise<T> {
    const completion = await client.chat.completions.create({
        max_completion_tokens: options.maxTokens,
        messages: [
            { content: options.system, role: 'system' },
            { content: options.user, role: 'user' },
        ],
        model: options.model,
        ...(options.reasoningEffort
            ? { reasoning_effort: options.reasoningEffort }
            : {}),
    })

    recordUsage(completion.usage)

    const choice = completion.choices[0]
    const content = choice?.message.content

    if (!content) {
        throw new Error(
            `${options.model} returned no content (finish_reason: ${choice?.finish_reason ?? 'unknown'}, ` +
                `completion tokens: ${completion.usage?.completion_tokens ?? 0}). ` +
                'Reasoning models can spend the whole budget before emitting an answer — raise max_tokens.'
        )
    }

    const parsed = options.schema.safeParse(extractJson(content))

    if (!parsed.success) {
        throw new Error(
            `${options.model} schema mismatch: ${z.prettifyError(parsed.error)}`
        )
    }

    return parsed.data
}
