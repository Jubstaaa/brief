import OpenAI from 'openai'

export interface Reply {
    content: null | string
    finish: string
    refusal?: string
}

export interface Sent {
    body: Record<string, unknown>
    url: string
}

export function clientReplying(reply: Reply, sent: Sent[] = []): OpenAI {
    const fakeFetch = (input: Request | string | URL, init?: RequestInit) => {
        const url = input instanceof Request ? input.url : String(input)
        sent.push({
            body: JSON.parse(init?.body as string) as Record<string, unknown>,
            url,
        })

        return Promise.resolve(
            Response.json({
                choices: [
                    {
                        finish_reason: reply.finish,
                        index: 0,
                        message: {
                            content: reply.content,
                            refusal: reply.refusal ?? null,
                            role: 'assistant',
                        },
                    },
                ],
                created: 1,
                id: 'x',
                model: 'm',
                object: 'chat.completion',
                usage: {
                    completion_tokens: 4,
                    prompt_tokens: 6,
                    total_tokens: 10,
                },
            })
        )
    }

    return new OpenAI({
        apiKey: 'test-key',
        baseURL: 'https://inference.example/v1',
        fetch: fakeFetch,
        maxRetries: 0,
    })
}
