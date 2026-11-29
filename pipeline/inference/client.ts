import OpenAI from 'openai'

import type { CompleteOptions } from './structured'

import { INFERENCE_BASE_URL, MAX_RETRIES, REQUEST_TIMEOUT_MS } from './config'
import { completeStructuredWith } from './structured'
import { completeFromTextWith } from './text'

let cached: OpenAI | undefined

export function completeFromText<T>(options: CompleteOptions<T>): Promise<T> {
    return completeFromTextWith(client(), options)
}

export function completeStructured<T>(options: CompleteOptions<T>): Promise<T> {
    return completeStructuredWith(client(), options)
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
