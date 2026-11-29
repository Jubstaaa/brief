const MAX_SKIPPED_RATIO = 1 / 3

export function assertComplete(
    stage: string,
    skipped: number,
    total: number
): void {
    if (skipped > total * MAX_SKIPPED_RATIO) {
        throw new Error(
            `${stage} skipped ${skipped} of ${total}, more than a third: refusing to publish an incomplete week`
        )
    }
}
