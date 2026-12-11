import { env } from '@/lib/env'

export const SPACES_REGION = env.SPACES_REGION

export const SPACES_BUCKET = env.SPACES_BUCKET

export const SPACES_ENDPOINT =
    env.SPACES_ENDPOINT ?? `https://${SPACES_REGION}.digitaloceanspaces.com`

export const SPACES_PUBLIC_BASE_URL =
    env.SPACES_PUBLIC_BASE_URL ??
    `https://${SPACES_BUCKET}.${SPACES_REGION}.digitaloceanspaces.com`

export const WEEK_KEY_PREFIX = 'weeks/'

export const INDEX_KEY = 'index.json'
