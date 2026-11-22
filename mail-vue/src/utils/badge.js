let baseFavicon = ''

function ensureBaseFavicon() {
    if (baseFavicon) {
        return baseFavicon
    }
    const link = document.querySelector('link[rel="icon"]')
    baseFavicon = link?.getAttribute('href') || `${import.meta.env.BASE_URL}mail-pwa.png`
    return baseFavicon
}

function currentIconLink() {
    let link = document.querySelector('link[rel="icon"]')
    if (!link) {
        link = document.createElement('link')
        link.rel = 'icon'
        document.head.appendChild(link)
    }
    return link
}

// 用 canvas 画一个带数字的圆点当 favicon，0 时还原原始图标。
export function setFaviconBadge(count) {
    const value = Number(count) || 0
    const link = currentIconLink()

    if (value <= 0) {
        link.href = ensureBaseFavicon()
        return
    }

    try {
        const size = 64
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d')
        if (!ctx) {
            return
        }

        ctx.fillStyle = '#4f46e5'
        ctx.beginPath()
        ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2)
        ctx.fill()

        const text = value > 99 ? '99+' : String(value)
        ctx.fillStyle = '#ffffff'
        ctx.font = `bold ${text.length > 2 ? 26 : 34}px -apple-system, "Segoe UI", sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(text, size / 2, size / 2 + 1)

        link.href = canvas.toDataURL('image/png')
    } catch (e) {
        console.error(e)
    }
}
