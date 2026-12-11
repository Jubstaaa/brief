import { z } from 'zod'

// An empty value, as `KEY=` in an env file leaves it, means "use the default".
function emptyAsUnset<T extends z.ZodType>(schema: T) {
    return z.preprocess(value => (value === '' ? undefined : value), schema)
}

const envSchema = z.object({
    BRIEF_DRAFT_MODEL: emptyAsUnset(z.string().default('router:writing')),
    BRIEF_INPUT_USD_PER_MTOK: emptyAsUnset(
        z.coerce.number().nonnegative().optional()
    ),
    BRIEF_LANGUAGE: emptyAsUnset(z.string().default('Turkish')),
    BRIEF_OUTPUT_USD_PER_MTOK: emptyAsUnset(
        z.coerce.number().nonnegative().optional()
    ),
    BRIEF_SITE_URL: emptyAsUnset(
        z.url().default('https://brief.ilkerbalcilar.com')
    ),
    BRIEF_TRIAGE_MODEL: emptyAsUnset(z.string().default('router:general')),
    DO_INFERENCE_BASE_URL: emptyAsUnset(
        z.url().default('https://inference.do-ai.run/v1')
    ),
    SPACES_BUCKET: emptyAsUnset(z.string().default('brief-weekly')),
    SPACES_ENDPOINT: emptyAsUnset(z.url().optional()),
    SPACES_PUBLIC_BASE_URL: emptyAsUnset(z.url().optional()),
    SPACES_REGION: emptyAsUnset(z.string().default('fra1')),
})

/** The non-secret settings, validated once; secrets are read where they are used. */
export const env = envSchema.parse(process.env)
