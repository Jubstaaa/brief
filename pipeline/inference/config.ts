import { env } from '@/lib/env'

export const INFERENCE_BASE_URL = env.DO_INFERENCE_BASE_URL

export const PROVIDER_NAME = 'digitalocean'

export const FALLBACK_MODEL = 'router:general'

export const TRIAGE_MODEL = env.BRIEF_TRIAGE_MODEL

export const TRIAGE_REASONING_EFFORT = 'low' as const

export const DRAFT_MODEL = env.BRIEF_DRAFT_MODEL

export const OUTPUT_LANGUAGE = env.BRIEF_LANGUAGE

export const TRIAGE_MAX_TOKENS = 8_000

export const DRAFT_REASONING_EFFORT = 'none' as const

export const DRAFT_MAX_TOKENS = 9_000

export const HIGHLIGHTS_PER_REPO = 6

export const MAX_RETRIES = 3

export const MAX_REGENERATIONS = 2

export const REQUEST_TIMEOUT_MS = 600_000

export const MAX_CODE_BLOCKS = 3

export const INPUT_USD_PER_MTOK = env.BRIEF_INPUT_USD_PER_MTOK

export const OUTPUT_USD_PER_MTOK = env.BRIEF_OUTPUT_USD_PER_MTOK
