import type { LanguageModelUsage } from 'ai'

export interface UsageTotals {
    calls: number
    inputTokens: number
    outputTokens: number
}

const totals: UsageTotals = { calls: 0, inputTokens: 0, outputTokens: 0 }

export function recordUsage(usage: LanguageModelUsage): void {
    totals.calls += 1
    totals.inputTokens += usage.inputTokens ?? 0
    totals.outputTokens += usage.outputTokens ?? 0
}

export function usageTotals(): UsageTotals {
    return { ...totals }
}
