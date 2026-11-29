import OpenAI from 'openai'

import type { CompleteOptions } from './structured'

import { INFERENCE_BASE_URL, MAX_RETRIES, REQUEST_TIMEOUT_MS } from './config'
import { completeWith } from './structured'

let cached: OpenAI | undefined

export function complete<T>(options: CompleteOptions<T>): Promise<T> {
    return completeWith(client(), options)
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
