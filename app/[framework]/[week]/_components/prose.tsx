import Markdown, {
    type AllowElement,
    defaultUrlTransform,
} from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import remarkGfm from 'remark-gfm'

const PROSE_BASE = [
    'prose prose-neutral dark:prose-invert max-w-none',
    'prose-headings:text-ink prose-strong:text-ink',
    'prose-code:bg-chip prose-code:border prose-code:border-line',
    'prose-code:rounded prose-code:px-1.5 prose-code:py-0.5',
    'prose-code:font-normal',
    'prose-code:before:content-none prose-code:after:content-none',
    'prose-pre:bg-panel prose-pre:border prose-pre:border-line',
    'prose-pre:text-ink',
    '[&_pre_code]:border-0 [&_pre_code]:bg-transparent [&_pre_code]:p-0',
].join(' ')

const LINK_HOSTS = new Set(['github.com', 'npmjs.com', 'www.npmjs.com'])

const PROSE_ELEMENTS = [
    'a',
    'br',
    'code',
    'del',
    'em',
    'li',
    'ol',
    'p',
    'pre',
    'span',
    'strong',
    'ul',
]

const INLINE_ELEMENTS = ['code', 'em', 'strong']

const PROSE_MUTED_CLASS = `${PROSE_BASE} prose-p:text-muted prose-p:text-sm`

export interface ProseProps {
    content: string
    muted?: boolean
}

export function InlineProse({ content }: Pick<ProseProps, 'content'>) {
    return (
        <Markdown allowedElements={INLINE_ELEMENTS} unwrapDisallowed>
            {content}
        </Markdown>
    )
}

export default function Prose({ content, muted = false }: ProseProps) {
    return (
        <div className={muted ? PROSE_MUTED_CLASS : PROSE_BASE}>
            <Markdown
                allowedElements={PROSE_ELEMENTS}
                allowElement={hasTarget}
                rehypePlugins={[rehypeHighlight]}
                remarkPlugins={[remarkGfm]}
                unwrapDisallowed
                urlTransform={allowedLink}>
                {content}
            </Markdown>
        </div>
    )
}

function allowedLink(url: string): null | string {
    const safe = defaultUrlTransform(url)
    const parsed = URL.parse(safe)

    return parsed?.protocol === 'https:' && LINK_HOSTS.has(parsed.hostname)
        ? safe
        : null
}

const hasTarget: AllowElement = element =>
    element.tagName !== 'a' || typeof element.properties.href === 'string'
