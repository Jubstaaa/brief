import type { z } from 'zod'

import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import {
    APICallError,
    extractJsonMiddleware,
    generateText,
    type LanguageModel,
    NoObjectGeneratedError,
    NoOutputGeneratedError,
    Output,
    wrapLanguageModel,
} from 'ai'
import { consola } from 'consola'
import { retry } from 'es-toolkit'

import { env } from '@/lib/env'

import {
    FALLBACK_MODEL,
    INFERENCE_BASE_URL,
    MAX_REGENERATIONS,
    MAX_RETRIES,
    PROVIDER_NAME,
    REQUEST_TIMEOUT_MS,
} from './config'
import { recordUsage } from './usage'

export interface CompleteOptions<T> {
    maxTokens: number
    model: string
    reasoningEffort?: ReasoningEffort | undefined
    schema: z.ZodType<T>
    structuredOutputs: boolean
    system: string
    user: string
}

type ReasoningEffort = 'high' | 'low' | 'medium' | 'none'

globalThis.AI_SDK_LOG_WARNINGS = false

const REJECTED_REQUEST = new Set([400, 404, 422])

export async function complete<T>(options: CompleteOptions<T>): Promise<T> {
    try {
        return await generateValid(options)
    } catch (error) {
        if (!isRejected(error) || options.model === FALLBACK_MODEL) {
            throw error
        }

        consola.warn(
            `model ${options.model} rejected the request, falling back to ${FALLBACK_MODEL}`,
            error
        )

        return generateValid({
            ...options,
            model: FALLBACK_MODEL,
            reasoningEffort: undefined,
            structuredOutputs: false,
        })
    }
}

async function generate<T>(options: CompleteOptions<T>): Promise<T> {
    const result = await generateText({
        instructions: options.system,
        maxOutputTokens: options.maxTokens,
        maxRetries: MAX_RETRIES,
        model: languageModel(options.model, options.structuredOutputs),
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

async function generateValid<T>(options: CompleteOptions<T>): Promise<T> {
    return retry(async () => generate(options), {
        retries: MAX_REGENERATIONS,
        shouldRetry: (error, attempt) => {
            if (!isInvalidAnswer(error)) {
                return false
            }

            if (NoObjectGeneratedError.isInstance(error) && error.usage) {
                recordUsage(error.usage)
            }

            consola.warn(
                `${options.model} gave an invalid answer (attempt ${attempt + 1} of ${MAX_REGENERATIONS + 1})`,
                error
            )

            return true
        },
    })
}

function isInvalidAnswer(error: unknown): boolean {
    return (
        NoObjectGeneratedError.isInstance(error) ||
        NoOutputGeneratedError.isInstance(error)
    )
}

function isRejected(error: unknown): boolean {
    return (
        APICallError.isInstance(error) &&
        REJECTED_REQUEST.has(error.statusCode ?? 0)
    )
}

function languageModel(id: string, structuredOutputs: boolean): LanguageModel {
    return wrapLanguageModel({
        middleware: extractJsonMiddleware(),
        model: provider(structuredOutputs)(id),
    })
}

function provider(supportsStructuredOutputs: boolean) {
    const apiKey = env.DO_INFERENCE_API_KEY

    if (!apiKey) {
        throw new Error('DO_INFERENCE_API_KEY is not set')
    }

    return createOpenAICompatible({
        apiKey,
        baseURL: INFERENCE_BASE_URL,
        name: PROVIDER_NAME,
        supportsStructuredOutputs,
    })
}
