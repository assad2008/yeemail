// 转发式代收：服务商目录与状态枚举。
// 注意：provider key 必须与后端 mail-worker/src/utils/forward-utils.js 的 FORWARD_PROVIDERS 保持一致。
// 图标名已用 Iconify API 校验过（api.iconify.design/<prefix>/<name>.svg 返回 200），
// 其中 mdi:icloud、simple-icons:feishu 都不存在，所以 iCloud 用 simple-icons:icloud，
// 飞书用 ByteDance 自家图标集里的 icon-park:lark。
// guideKeys / labelKey 指向 i18n 文案。
export const ForwardProviderEnum = {
  GMAIL: 'gmail',
  QQ: 'qq',
  NETEASE: '163',
  OUTLOOK: 'outlook',
  ICLOUD: 'icloud',
  FEISHU: 'feishu',
  SINA: 'sina',
  CUSTOM: 'custom'
}

export const ForwardSourceStatusEnum = {
  PENDING: 'pending',
  ACTIVE: 'active',
  PAUSED: 'paused'
}

export const FORWARD_PROVIDERS = [
  {
    key: ForwardProviderEnum.GMAIL,
    label: 'Gmail',
    labelKey: 'forwardProviderGmail',
    color: '#EA4335',
    icon: 'logos:google-gmail',
    homepage: 'https://mail.google.com',
    domains: ['gmail.com', 'googlemail.com'],
    guideKeys: ['forwardGuideGmail1', 'forwardGuideGmail2', 'forwardGuideGmail3']
  },
  {
    key: ForwardProviderEnum.QQ,
    label: 'QQ',
    labelKey: 'forwardProviderQq',
    color: '#12B7F5',
    icon: 'simple-icons:tencentqq',
    homepage: 'https://mail.qq.com',
    domains: ['qq.com', 'vip.qq.com', 'foxmail.com'],
    guideKeys: ['forwardGuideQq1', 'forwardGuideQq2', 'forwardGuideQq3']
  },
  {
    key: ForwardProviderEnum.NETEASE,
    label: '163',
    labelKey: 'forwardProvider163',
    color: '#D9292E',
    icon: 'arcticons:netease-mail',
    homepage: 'https://mail.163.com',
    domains: ['163.com', '126.com', 'yeah.net'],
    guideKeys: ['forwardGuide1631', 'forwardGuide1632', 'forwardGuide1633']
  },
  {
    key: ForwardProviderEnum.OUTLOOK,
    label: 'Outlook',
    labelKey: 'forwardProviderOutlook',
    color: '#0078D4',
    icon: 'simple-icons:microsoftoutlook',
    homepage: 'https://outlook.live.com/mail/0/',
    domains: ['outlook.com', 'hotmail.com', 'live.com', 'msn.com'],
    guideKeys: ['forwardGuideOutlook1', 'forwardGuideOutlook2', 'forwardGuideOutlook3']
  },
  {
    key: ForwardProviderEnum.ICLOUD,
    label: 'iCloud',
    labelKey: 'forwardProviderIcloud',
    color: '#3693F3',
    icon: 'simple-icons:icloud',
    homepage: 'https://www.icloud.com/mail',
    domains: ['icloud.com', 'me.com', 'mac.com'],
    guideKeys: ['forwardGuideIcloud1', 'forwardGuideIcloud2', 'forwardGuideIcloud3']
  },
  {
    key: ForwardProviderEnum.FEISHU,
    label: '飞书',
    labelKey: 'forwardProviderFeishu',
    color: '#3370FF',
    icon: 'icon-park:lark',
    homepage: 'https://www.feishu.cn',
    domains: ['feishu.cn', 'larksuite.com', 'feishu.net'],
    guideKeys: ['forwardGuideFeishu1', 'forwardGuideFeishu2', 'forwardGuideFeishu3']
  },
  {
    key: ForwardProviderEnum.SINA,
    label: '新浪',
    labelKey: 'forwardProviderSina',
    color: '#E6162D',
    icon: 'mdi:email-outline',
    homepage: 'https://mail.sina.com.cn',
    domains: ['sina.com', 'sina.cn', 'sina.com.cn', 'vip.sina.com', '2008.sina.com'],
    guideKeys: ['forwardGuideSina1', 'forwardGuideSina2', 'forwardGuideSina3']
  },
  {
    key: ForwardProviderEnum.CUSTOM,
    label: '其他',
    labelKey: 'forwardProviderCustom',
    color: '#409EFF',
    icon: 'mdi:email-sync-outline',
    homepage: '',
    domains: [],
    guideKeys: ['forwardGuideCustom1', 'forwardGuideCustom2', 'forwardGuideCustom3']
  }
]

const PROVIDER_MAP = FORWARD_PROVIDERS.reduce((map, item) => {
  map[item.key] = item
  return map
}, {})

export function providerMeta(provider) {
  return PROVIDER_MAP[provider] || PROVIDER_MAP[ForwardProviderEnum.CUSTOM]
}

// 按原邮箱域名反推服务商，用户切换地址时自动选中对应卡片。
export function guessProviderByEmail(email) {
  const domain = String(email || '').split('@')[1]?.trim().toLowerCase() || ''
  if (!domain) return ''
  const matched = FORWARD_PROVIDERS.find(item => item.domains.includes(domain))
  return matched?.key || ''
}
