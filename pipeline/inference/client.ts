import type { z } from 'zod'

import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import {
    APICallError,
    extractJsonMiddleware,
    generateText,
    type LanguageModel,
    Output,
    wrapLanguageModel,
} from 'ai'
import { consola } from 'consola'

import { env } from '@/lib/env'

import {
    FALLBACK_MODEL,
    INFERENCE_BASE_URL,
    MAX_RETRIES,
    PROVIDER_NAME,
    REQUEST_TIMEOUT_MS,
} from './config'
import { recordUsage } from './usage'

export interface CompleteOptions<T> {
    maxTokens: number
    model: string
    reasoningEffort: ReasoningEffort
    schema: z.ZodType<T>
    system: string
    user: string
}

type Provider = ReturnType<typeof createOpenAICompatible>

type ReasoningEffort = 'high' | 'low' | 'medium' | 'none'

globalThis.AI_SDK_LOG_WARNINGS = false

let cached: Provider | undefined

export async function complete<T>(options: CompleteOptions<T>): Promise<T> {
    try {
        return await generate(options)
    } catch (error) {
        if (!isModelNotFound(error) || options.model === FALLBACK_MODEL) {
            throw error
        }

        consola.warn(
            `model ${options.model} was not found, retrying once with ${FALLBACK_MODEL}`
        )

        return generate({ ...options, model: FALLBACK_MODEL })
    }
}

async function generate<T>(options: CompleteOptions<T>): Promise<T> {
    const result = await generateText({
        instructions: options.system,
        maxOutputTokens: options.maxTokens,
        maxRetries: MAX_RETRIES,
        model: languageModel(options.model),
        output: Output.object({ schema: options.schema }),
        prompt: options.user,
        providerOptions: {
            [PROVIDER_NAME]: { reasoningEffort: options.reasoningEffort },
        },
        timeout: REQUEST_TIMEOUT_MS,
    })

    recordUsage(result.usage)
    consola.debug(
        `${options.model} answered as ${result.finalStep.response.modelId}`
    )

    return result.output
}

function isModelNotFound(error: unknown): boolean {
    return APICallError.isInstance(error) && error.statusCode === 404
}

function languageModel(id: string): LanguageModel {
    return wrapLanguageModel({
        middleware: extractJsonMiddleware(),
        model: provider()(id),
    })
}

function provider(): Provider {
    if (!cached) {
        const apiKey = env.DO_INFERENCE_API_KEY

        if (!apiKey) {
            throw new Error('DO_INFERENCE_API_KEY is not set')
        }

        cached = createOpenAICompatible({
            apiKey,
            baseURL: INFERENCE_BASE_URL,
            name: PROVIDER_NAME,
        })
    }

    return cached
}
