const NOTIFY_KEY = 'mail-desktop-notify'

export function isNotifySupported() {
    return typeof window !== 'undefined' && 'Notification' in window
}

export function isNotifyEnabled() {
    return localStorage.getItem(NOTIFY_KEY) === '1'
}

export function setNotifyEnabled(value) {
    localStorage.setItem(NOTIFY_KEY, value ? '1' : '0')
}

export function notifyPermission() {
    if (!isNotifySupported()) {
        return 'unsupported'
    }
    return Notification.permission
}

export async function requestNotifyPermission() {
    if (!isNotifySupported()) {
        return 'unsupported'
    }
    if (Notification.permission === 'granted' || Notification.permission === 'denied') {
        return Notification.permission
    }
    try {
        return await Notification.requestPermission()
    } catch (e) {
        return 'denied'
    }
}

// 只在页面不可见时提示，避免和站内列表刷新重复。
export function showMailNotification({ title, body, tag, onClick }) {
    if (!isNotifySupported() || Notification.permission !== 'granted' || !isNotifyEnabled()) {
        return null
    }
    if (document.visibilityState === 'visible') {
        return null
    }

    try {
        const notification = new Notification(title || 'Cloud Mail', {
            body: body || '',
            tag,
            icon: `${import.meta.env.BASE_URL}mail-pwa.png`
        })
        notification.onclick = () => {
            window.focus()
            onClick?.()
            notification.close()
        }
        return notification
    } catch (e) {
        console.error(e)
        return null
    }
}
