import type { ParsedChatCompletion } from 'openai/resources/chat/completions'

import { describe, expect, test } from 'bun:test'

import { recordUsage, unwrap, usageTotals } from './completion-result'

function completion(
    parsed: null | { answer: string },
    finish = 'stop'
): ParsedChatCompletion<{ answer: string }> {
    return {
        choices: [{ finish_reason: finish, message: { parsed } }],
        usage: { completion_tokens: 7 },
    } as ParsedChatCompletion<{ answer: string }>
}

describe('unwrap', () => {
    test('returns the parsed answer', () => {
        expect(unwrap(completion({ answer: 'yes' }), 'm')).toEqual({
            answer: 'yes',
        })
    })

    test('explains an empty answer with finish reason and token count', () => {
        expect(() => unwrap(completion(null, 'length'), 'glm')).toThrow(
            'glm returned no parsable content (finish_reason: length, completion tokens: 7)'
        )
    })

    test('reports an unknown finish reason when there are no choices', () => {
        const empty = {
            choices: [],
        } as unknown as ParsedChatCompletion<unknown>

        expect(() => unwrap(empty, 'm')).toThrow('finish_reason: unknown')
    })
})

describe('recordUsage', () => {
    test('accumulates calls and tokens, tolerating missing usage', () => {
        const before = usageTotals()

        recordUsage({ completion_tokens: 3, prompt_tokens: 5, total_tokens: 8 })
        recordUsage(undefined)

        expect(usageTotals()).toEqual({
            calls: before.calls + 2,
            inputTokens: before.inputTokens + 5,
            outputTokens: before.outputTokens + 3,
        })
    })
})
