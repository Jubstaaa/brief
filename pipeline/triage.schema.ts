import { z } from 'zod'

import { BRIEF_KINDS, type BriefKind } from '@/lib/domain/brief'
import { HIGHLIGHTS_PER_REPO } from '@/pipeline/inference/config'

const briefKindSchema = z.enum(BRIEF_KINDS)

export const repoTriageSchema = z.object({
    picks: z
        .array(
            z.object({
                kind: briefKindSchema,
                pr: z.number().int().positive(),
                reason: z.string().min(1),
            })
        )
        // A model that overshoots the limit in the prompt gets its extra picks cut, not
        // a failed (and paid) call; only a runaway answer is rejected.
        .max(HIGHLIGHTS_PER_REPO * 2),
})

export interface Triage {
    failed: number
    picks: TriagePick[]
}

export interface TriagePick {
    kind: BriefKind
    pr: number
    reason: string
    repo: string
}
