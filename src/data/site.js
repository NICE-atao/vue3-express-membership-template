/**
 * 站点内容数据集中管理
 * 修改文案、价格、特性等只需编辑此文件，全站自动生效
 */

export const brand = {
  name: "精靈學院",
  nameEn: "RioLU.443",
  slogan: "全球中继网络服务供应商",
};

export const navLinks = [
  { label: "服务特色", href: "#features" },
  { label: "设备支持", href: "#devices" },
  { label: "应用与流媒体", href: "#streaming" },
  { label: "套餐价格", href: "#pricing" },
  { label: "常见问题", href: "#faq" },
];

export const hero = {
  eyebrow: "全球中继网络服务供应商",
  titleTop: "加速访问全世界网络",
  titleGradient: "突破阻碍 · 畅享全球",
  subtitle:
    "基于全新的网络协议与专有线路，随时随地畅快体验全球互联网。轻松进行社交、学术交流、视频影音、跨境电商，为各行各业客户保护您的数据。",
  ctaPrimary: { text: "立即开始", href: "#pricing" },
  ctaSecondary: { text: "了解更多", href: "#features" },
  trust: [
    { strong: "ISP 级别", span: "原生 IP" },
    { strong: "高可用", span: "稳定线路" },
    { strong: "全加密", span: "保护隐私" },
  ],
  floatCards: [
    { icon: "⚡", strong: "极速连接", small: "低延迟 · 高带宽", position: "top-left" },
    { icon: "🛡️", strong: "安全加密", small: "数据全程保护", position: "bottom-right" },
  ],
};

export const stats = [
  { value: 100, suffix: "+", label: "国际节点" },
  { value: 25, suffix: "+", label: "国家地区" },
  { value: 6500, suffix: "+", label: "满意用户" },
  { value: 99.9, suffix: "%", decimals: 1, label: "服务可用性" },
];

export const featuresSection = {
  tag: "为什么选择精靈學院",
  title: "为你量身定制的服务",
  titleGradient: "量身定制",
  desc: "可靠的基础设施，并能提供您喜爱的诸多功能",
};

export const features = [
  {
    icon: "bolt",
    color: "cyan",
    title: "高速稳定",
    desc: "基于最新网络协议和专有线路，极速的访问速度，同时保护您的隐私安全。",
  },
  {
    icon: "globe",
    color: "blue",
    title: "畅游全网",
    desc: "想看 Netflix、Disney+、港台流媒体？没问题，原生 IP 广泛覆盖各地区内容。",
  },
  {
    icon: "monitor",
    color: "purple",
    title: "便携设置",
    desc: "我们的服务适用于 macOS、iOS、Android、Windows 和 Linux，轻松上手。",
  },
  {
    icon: "network",
    color: "cyan",
    title: "全网互联",
    desc: "通过我们的中继隧道连接至全网内容提供商，访问更加快速稳定。",
  },
  {
    icon: "signal",
    color: "blue",
    title: "运营商友好",
    desc: "我们的产品与您当地运营商兼容，适用于您的固网与移动网络。",
  },
  {
    icon: "apps",
    color: "purple",
    title: "多应用兼容",
    desc: "提供全面且可靠的第三方应用程序兼容，由众多创新公司和开发人员开发。",
  },
];

export const devicesSection = {
  tag: "全平台覆盖",
  title: "在你心爱的电子设备中使用",
  desc: "无论是移动的手机还是固定的电脑，随时随处可用。借助第三方客户端，可在手机、电脑、路由器、游戏机、电视盒子中使用。",
};

export const devices = [
  { icon: "monitor", name: "Windows", desc: "x64 / arm64", link: "下载安装包 →" },
  { icon: "apple", name: "macOS", desc: "Intel / Apple Silicon", link: "下载安装包 →" },
  { icon: "phone-ios", name: "iOS", desc: "App Store 客户端", link: "前往 App Store →" },
  { icon: "phone-android", name: "Android", desc: "第三方客户端", link: "获取客户端 →" },
  { icon: "linux", name: "Linux", desc: "命令行 / 图形客户端", link: "查看教程 →" },
  { icon: "tv", name: "更多设备", desc: "路由器 / 游戏机 / 电视盒子", link: "查看方案 →" },
];

export const streamingSection = {
  tag: "解锁精彩世界",
  title: "加速限制区域网站",
  titleLine2: "观赏和聆听优质内容",
  desc: "通过精靈學院的服务，可以观看包括 Netflix、Disney+、HBO、AbemaTV 等在内的多种流媒体视频，聆听包括 Spotify 等在内的流媒体音乐。",
  checks: [
    "过滤常用网站广告、视频广告与流媒体广告",
    "智能分流系统，国内网站直连，增强体验",
    "Apple 服务加速（App Store、Apple Music、iCloud、iTunes 等）",
    "全网常用网站加速（Google、GitHub 等）",
    "传输过程使用最强加密方式，保护数据和隐私",
  ],
};

export const apps = [
  { symbol: "N", name: "Netflix", tile: "tile-netflix" },
  { symbol: "D+", name: "Disney+", tile: "tile-disney" },
  { symbol: "MAX", name: "HBO Max", tile: "tile-hbo" },
  { symbol: "▶", name: "YouTube", tile: "tile-youtube" },
  { symbol: "♫", name: "Spotify", tile: "tile-spotify" },
  { symbol: "", name: "Apple", tile: "tile-apple" },
  { symbol: "♪", name: "TikTok", tile: "tile-tiktok" },
  { symbol: "⋯", name: "更多", tile: "tile-other" },
];

export const pricingSection = {
  tag: "出色的体验 · 意想不到的价格",
  title: "选择适合你的套餐",
  titleGradient: "套餐",
  desc: "不要把宝贵的时间浪费在等待上。即刻开启全网网络中继服务，在任何时间任何地点访问全球互联网。",
  note: "* 所有套餐均支持全平台客户端，部分高级特性需配合第三方客户端与托管规则使用。",
};

export const plans = [
  {
    name: "月付体验",
    desc: "入门首选，轻松体验",
    price: "19.90",
    period: "/ 每月",
    featured: false,
    badge: "",
    items: [
      "100GB / 月 使用流量",
      "5 个同时在线设备",
      "30+ 全网落地节点",
      "Netflix、HBO、Abema 等",
      "人工远程协助",
    ],
    cta: "选择此套餐",
  },
  {
    name: "轻度包月",
    desc: "日常使用，性价比之选",
    price: "29.90",
    period: "/ 每月",
    featured: true,
    badge: "最受欢迎",
    items: [
      "150GB 使用流量",
      "5 个同时在线设备",
      "30+ 全网落地节点",
      "Netflix、HBO、Abema 等",
      "优先技术支持",
    ],
    cta: "选择此套餐",
  },
  {
    name: "小流量年付",
    desc: "长期使用的实惠之选",
    price: "88",
    period: "/ 每月",
    featured: false,
    badge: "",
    items: [
      "20 个落地节点",
      "年付更优惠",
      "适合轻度使用者",
      "Netflix、HBO 等",
      "人工远程协助",
    ],
    cta: "选择此套餐",
  },
];

export const faqSection = {
  tag: "常见问题",
  title: "你想知道的，都在这里",
};

export const faqs = [
  {
    q: "精靈學院支持哪些平台和设备？",
    a: "我们的服务适用于 macOS、iOS、Android、Windows 和 Linux。借助第三方客户端，还可在路由器、游戏机、电视盒子等设备上使用。",
  },
  {
    q: "如何开始使用？",
    a: "选择一个合适的套餐完成订阅后，登录会员中心获取专属订阅配置，在对应平台的客户端中导入即可开始使用。我们提供人工远程协助，帮助你快速完成配置。",
  },
  {
    q: "我的数据和隐私安全吗？",
    a: "我们在传输过程中使用最强的加密方式，保护用户数据和隐私。同时提供智能分流系统，国内网站直连，兼顾速度与安全。",
  },
  {
    q: "支持哪些付款方式？",
    a: "会员中心支持多种主流支付方式，具体以订阅页面展示为准。如有任何疑问，欢迎联系售前咨询。",
  },
  {
    q: "一个账号可以在几台设备上使用？",
    a: "默认套餐支持 5 个设备同时在线。如需更多设备同时使用，请联系客服了解升级方案。",
  },
];

export const cta = {
  title: "开始使用优秀的",
  titleLine2: "全网网络中继服务",
  subtitle: "Start using outstanding global network relay service",
  primary: { text: "查看套餐", href: "#pricing" },
  secondary: { text: "售前咨询", href: "#faq" },
  meta: ["🛡️ 全程加密", "⚡ 极速线路", "🎧 全天候技术支持"],
};

export const footer = {
  intro:
    "致力于为用户提供高速稳定的高性价比网络中继服务，在您的订阅周期内提供一定程度的技术支持。",
  columns: [
    {
      title: "服务",
      links: [
        { label: "服务特色", href: "#features" },
        { label: "设备支持", href: "#devices" },
        { label: "应用与流媒体", href: "#streaming" },
        { label: "套餐价格", href: "#pricing" },
      ],
    },
    {
      title: "支持",
      links: [
        { label: "常见问题", href: "#faq" },
        { label: "售前咨询", href: "#cta" },
        { label: "技术支持", href: "#cta" },
        { label: "使用教程", href: "#faq" },
      ],
    },
    {
      title: "联系",
      links: [
        { label: "support@example.com", href: "mailto:support@example.com" },
        { label: "会员中心登录", href: "#" },
        { label: "备用域名发布页", href: "#" },
      ],
    },
  ],
  copyrightStart: 2022,
};