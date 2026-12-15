/**
 * 站点内容 / 站点设置的响应式状态（全局单例）
 *
 * - 默认值来自 src/data/site.js，保证后端不可用时官网仍可正常显示
 * - loadHomeContent / loadSiteSettings 内部做了去重，多次调用只会请求一次
 *   （传 force=true 可强制重新拉取）
 *
 * 数据来源：
 *   GET /api/content/home  → Hero 文案、FAQ 等（后台「官网内容」页编辑）
 *   GET /api/settings      → 站名、公告、客服邮箱（后台「站点设置」页编辑）
 */
import { ref } from "vue";
import { api } from "../api/client.js";
import {
  brand,
  hero as defaultHero,
  faqSection as defaultFaqSection,
  faqs as defaultFaqs,
} from "../data/site.js";

// ---------- 官网内容（Hero / FAQ） ----------

export const homeContent = ref({
  hero: {
    eyebrow: defaultHero.eyebrow,
    titleTop: defaultHero.titleTop,
    titleGradient: defaultHero.titleGradient,
    subtitle: defaultHero.subtitle,
    ctaPrimaryText: defaultHero.ctaPrimary.text,
    ctaSecondaryText: defaultHero.ctaSecondary.text,
  },
  faqSection: { ...defaultFaqSection },
  faqs: defaultFaqs.map((f) => ({ ...f })),
});

let contentPromise = null;

export function loadHomeContent(force = false) {
  if (contentPromise && !force) return contentPromise;
  contentPromise = (async () => {
    try {
      const data = await api.homeContent();
      if (data && data.content) {
        homeContent.value = {
          hero: { ...homeContent.value.hero, ...(data.content.hero || {}) },
          faqSection: {
            ...homeContent.value.faqSection,
            ...(data.content.faqSection || {}),
          },
          faqs: Array.isArray(data.content.faqs)
            ? data.content.faqs
            : homeContent.value.faqs,
        };
      }
    } catch {
      // 接口不可用：保持 site.js 默认值
    }
  })();
  return contentPromise;
}

// ---------- 站点设置（站名 / 公告 / 客服邮箱） ----------

export const siteSettings = ref({
  site_name: brand.name,
  site_name_en: brand.nameEn,
  support_email: "",
  notice: "",
});

let settingsPromise = null;

export function loadSiteSettings(force = false) {
  if (settingsPromise && !force) return settingsPromise;
  settingsPromise = (async () => {
    try {
      const data = await api.settings();
      if (data && data.settings) {
        siteSettings.value = { ...siteSettings.value, ...data.settings };
      }
    } catch {
      // 保持默认值
    }
  })();
  return settingsPromise;
}