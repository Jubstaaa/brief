export interface RepoConfig {
    label: string
    locative: string
    noise?: RegExp[]
    owner: string
    repo: string
    slug: string
    title: string
}

const REACT_NATIVE_NOISE: RegExp[] = [
    /^translation auto-update/i,
    /^Deploy \d+\.\d+\.\d+ to xplat/i,
    /^Drop RCT_EXPORT_METHOD/i,
    /^xplat\/js\//i,
]

const TYPESCRIPT_NOISE: RegExp[] = [
    /^Update (localization files|deps|PGO file)/i,
    /^(Add|Additional|Delete|More)\b.+\btests?\b/i,
]

const BUN_NOISE: RegExp[] = [
    /^mordant:/i,
    /^(Bump|Pin|Update|Upgrade) WebKit\b/i,
    /^Bump to \d/i,
]

export const REPOS: RepoConfig[] = [
    {
        label: 'react',
        locative: "React'te",
        owner: 'facebook',
        repo: 'react',
        slug: 'react',
        title: 'React',
    },
    {
        label: 'next.js',
        locative: "Next.js'te",
        owner: 'vercel',
        repo: 'next.js',
        slug: 'next-js',
        title: 'Next.js',
    },
    {
        label: 'react-native',
        locative: "React Native'de",
        noise: REACT_NATIVE_NOISE,
        owner: 'facebook',
        repo: 'react-native',
        slug: 'react-native',
        title: 'React Native',
    },
    {
        label: 'expo',
        locative: "Expo'da",
        owner: 'expo',
        repo: 'expo',
        slug: 'expo',
        title: 'Expo',
    },
    {
        label: 'typescript',
        locative: "TypeScript'te",
        noise: TYPESCRIPT_NOISE,
        owner: 'microsoft',
        repo: 'TypeScript',
        slug: 'typescript',
        title: 'TypeScript',
    },
    {
        label: 'bun',
        locative: "Bun'da",
        noise: BUN_NOISE,
        owner: 'oven-sh',
        repo: 'bun',
        slug: 'bun',
        title: 'Bun',
    },
    {
        label: 'hono',
        locative: "Hono'da",
        owner: 'honojs',
        repo: 'hono',
        slug: 'hono',
        title: 'Hono',
    },
]

export function findRepo(label: string): RepoConfig | undefined {
    return REPOS.find(repo => repo.label === label)
}

export function findRepoBySlug(slug: string): RepoConfig | undefined {
    return REPOS.find(repo => repo.slug === slug)
}
