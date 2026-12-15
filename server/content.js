/**
 * 官网内容管理（首页 Hero 文案 / FAQ 等）
 *
 * 内容以 JSON 形式存储在 site_content 表中（key = 'home'）。
 * - 首次访问时自动用 DEFAULT_HOME_CONTENT 初始化
 * - 后台「官网内容」页可编辑，官网通过公开接口 GET /api/content/home 动态渲染
 * - 前端 src/data/site.js 中保留同构默认值，作为接口不可用时的兜底
 *
 * ★ 二次开发提示：想增加可编辑的内容块（如 Banner、页脚文案），
 *   在 DEFAULT_HOME_CONTENT 中加一个字段，并在 validateHomeContent 中加校验即可。
 */
import { db } from "./db.js";

export const DEFAULT_HOME_CONTENT = {
  hero: {
    eyebrow: "全球中继网络服务供应商",
    titleTop: "加速访问全世界网络",
    titleGradient: "突破阻碍 · 畅享全球",
    subtitle:
      "基于全新的网络协议与专有线路，随时随地畅快体验全球互联网。轻松进行社交、学术交流、视频影音、跨境电商，为各行各业客户保护您的数据。",
    ctaPrimaryText: "立即开始",
    ctaSecondaryText: "了解更多",
  },
  faqSection: {
    tag: "常见问题",
    title: "你想知道的，都在这里",
  },
  faqs: [
    {
      q: "支持哪些平台和设备？",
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
  ],
};

// ---------- 校验 ----------

function cleanStr(v, maxLen, fallback = "") {
  if (typeof v !== "string") return fallback;
  const s = v.trim().slice(0, maxLen);
  return s || fallback;
}

/**
 * 校验并清洗后台提交的内容，返回安全的数据对象。
 * 非法字段回退到默认值；faqs 为空数组时保留（允许前台不显示 FAQ）。
 */
export function validateHomeContent(input) {
  const d = DEFAULT_HOME_CONTENT;
  const src = input && typeof input === "object" ? input : {};

  const heroIn = src.hero && typeof src.hero === "object" ? src.hero : {};
  const faqSectionIn =
    src.faqSection && typeof src.faqSection === "object" ? src.faqSection : {};

  const faqsIn = Array.isArray(src.faqs) ? src.faqs.slice(0, 30) : [];
  const faqs = faqsIn
    .map((f) => ({
      q: cleanStr(f && f.q, 120),
      a: typeof (f && f.a) === "string" ? f.a.trim().slice(0, 1000) : "",
    }))
    .filter((f) => f.q); // 问题为空的条目直接丢弃

  return {
    hero: {
      eyebrow: cleanStr(heroIn.eyebrow, 40, d.hero.eyebrow),
      titleTop: cleanStr(heroIn.titleTop, 60, d.hero.titleTop),
      titleGradient: cleanStr(heroIn.titleGradient, 60, d.hero.titleGradient),
      subtitle: cleanStr(heroIn.subtitle, 500, d.hero.subtitle),
      ctaPrimaryText: cleanStr(heroIn.ctaPrimaryText, 20, d.hero.ctaPrimaryText),
      ctaSecondaryText: cleanStr(
        heroIn.ctaSecondaryText,
        20,
        d.hero.ctaSecondaryText
      ),
    },
    faqSection: {
      tag: cleanStr(faqSectionIn.tag, 40, d.faqSection.tag),
      title: cleanStr(faqSectionIn.title, 60, d.faqSection.title),
    },
    faqs,
  };
}

// ---------- 读写 ----------

export function getHomeContent() {
  const row = db
    .prepare("SELECT value FROM site_content WHERE key = 'home'")
    .get();

  if (!row) {
    // 首次访问：用默认值初始化
    setHomeContent(DEFAULT_HOME_CONTENT);
    return structuredClone(DEFAULT_HOME_CONTENT);
  }

  try {
    // 与默认值合并，防止旧数据缺字段
    const saved = JSON.parse(row.value);
    const defaults = DEFAULT_HOME_CONTENT;
    return {
      hero: { ...defaults.hero, ...(saved.hero || {}) },
      faqSection: { ...defaults.faqSection, ...(saved.faqSection || {}) },
      faqs: Array.isArray(saved.faqs) ? saved.faqs : defaults.faqs,
    };
  } catch {
    return structuredClone(DEFAULT_HOME_CONTENT);
  }
}

export function setHomeContent(content) {
  const validated = validateHomeContent(content);
  db.prepare(
    `INSERT INTO site_content (key, value, updated_at)
     VALUES ('home', ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(JSON.stringify(validated));
  return validated;
}