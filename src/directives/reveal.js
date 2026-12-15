/**
 * v-reveal 滚动显现指令
 * 元素进入可视区时添加 .visible 类触发 CSS 动画
 * 同一父容器内的元素自动错开出现（stagger）
 */

const observerMap = new WeakMap();

function getObserver() {
  if (!("IntersectionObserver" in window)) return null;
  if (!getObserver._instance) {
    getObserver._instance = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("visible");
            getObserver._instance.unobserve(entry.target);
            observerMap.delete(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    );
  }
  return getObserver._instance;
}

export const reveal = {
  mounted(el) {
    // 尊重减少动态效果偏好：直接显示
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion || !("IntersectionObserver" in window)) {
      el.classList.add("visible");
      return;
    }

    el.classList.add("reveal");

    // 同组元素依次错开出现
    const parent = el.parentElement;
    if (parent) {
      const siblings = Array.from(parent.children).filter((c) =>
        c.classList.contains("reveal")
      );
      const index = siblings.indexOf(el);
      if (index >= 0) {
        el.style.setProperty("--reveal-delay", Math.min(index * 0.07, 0.5) + "s");
      }
    }

    const observer = getObserver();
    if (observer) {
      observer.observe(el);
      observerMap.set(el, observer);
    } else {
      el.classList.add("visible");
    }
  },
  unmounted(el) {
    const observer = observerMap.get(el);
    if (observer) {
      observer.unobserve(el);
      observerMap.delete(el);
    }
  },
};