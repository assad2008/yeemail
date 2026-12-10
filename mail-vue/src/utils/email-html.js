import DOMPurify from 'dompurify'

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName !== 'A' || node.getAttribute('target')?.toLowerCase() !== '_blank') return
    const rel = new Set((node.getAttribute('rel') || '').split(/\s+/).filter(Boolean))
    rel.add('noopener')
    rel.add('noreferrer')
    node.setAttribute('rel', [...rel].join(' '))
})

export function sanitizeEmailHtml(html) {
    if (!html) return html
    return DOMPurify.sanitize(html, {
        WHOLE_DOCUMENT: true,
        ADD_ATTR: ['target'],
    })
}

// 站点公告等富文本片段：白名单标签，属性只留链接 href。
// 服务端已做同样净化，这里是防止历史数据/接口被绕过的第二道防线。
const NOTICE_TAGS = [
    'br', 'p', 'div', 'span', 'strong', 'b', 'em', 'i', 'u', 's', 'small', 'sub', 'sup',
    'ul', 'ol', 'li', 'a', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'code', 'pre', 'hr',
]

export function sanitizeRichText(html) {
    if (!html) return ''
    return DOMPurify.sanitize(String(html), {
        ALLOWED_TAGS: NOTICE_TAGS,
        ALLOWED_ATTR: ['href', 'target', 'rel'],
        ALLOW_DATA_ATTR: false,
    })
}
