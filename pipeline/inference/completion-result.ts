import type { ParsedChatCompletion } from 'openai/resources/chat/completions'
import type { CompletionUsage } from 'openai/resources/completions'

export interface UsageTotals {
    calls: number
    inputTokens: number
    outputTokens: number
}

const totals: UsageTotals = { calls: 0, inputTokens: 0, outputTokens: 0 }

export function recordUsage(usage: CompletionUsage | undefined): void {
    totals.calls += 1
    totals.inputTokens += usage?.prompt_tokens ?? 0
    totals.outputTokens += usage?.completion_tokens ?? 0
}

export function unwrap<T>(
    completion: ParsedChatCompletion<T>,
    model: string
): T {
    const choice = completion.choices[0]
    const parsed = choice?.message.parsed

    if (parsed === null || parsed === undefined) {
        throw new Error(
            `${model} returned no parsable content (finish_reason: ${choice?.finish_reason ?? 'unknown'}, ` +
                `completion tokens: ${completion.usage?.completion_tokens ?? 0}). ` +
                'Reasoning models can spend the whole budget before emitting an answer — raise max_tokens.'
        )
    }

    return parsed
}

export function usageTotals(): UsageTotals {
    return { ...totals }
}
