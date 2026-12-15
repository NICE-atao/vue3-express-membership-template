<template>
  <svg
    :viewBox="viewBox"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    v-html="inner"
  />
</template>

<script setup>
import { computed } from "vue";

const props = defineProps({
  name: { type: String, required: true },
  viewBox: { type: String, default: "0 0 24 24" },
});

// 图标内部 SVG 片段（stroke/fill 由外部 CSS color 控制）
const icons = {
  // --- 服务特色 ---
  bolt: '<path d="M13 2L4.5 13.5H11L9.5 22 19 9.5h-6.5L13 2z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  globe:
    '<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.7"/><path d="M3.5 9.5h17M3.5 14.5h17M12 3a15.3 15.3 0 010 18M12 3a15.3 15.3 0 000 18" stroke="currentColor" stroke-width="1.4"/>',
  monitor:
    '<rect x="3" y="4.5" width="18" height="12" rx="2" stroke="currentColor" stroke-width="1.7"/><path d="M8 20h8M12 16.5V20" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  network:
    '<circle cx="5" cy="12" r="2.2" stroke="currentColor" stroke-width="1.7"/><circle cx="19" cy="5" r="2.2" stroke="currentColor" stroke-width="1.7"/><circle cx="19" cy="19" r="2.2" stroke="currentColor" stroke-width="1.7"/><path d="M7 11l10-5M7 13l10 5" stroke="currentColor" stroke-width="1.5"/>',
  signal:
    '<path d="M12 3v18M5 8c2-1.5 4.5-2.2 7-2.2S17 6.5 19 8M5 16c2 1.5 4.5 2.2 7 2.2s5-.7 7-2.2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  apps: '<rect x="4" y="4" width="7" height="7" rx="1.6" stroke="currentColor" stroke-width="1.7"/><rect x="13" y="4" width="7" height="7" rx="1.6" stroke="currentColor" stroke-width="1.7"/><rect x="4" y="13" width="7" height="7" rx="1.6" stroke="currentColor" stroke-width="1.7"/><path d="M16.5 13.5v6M13.5 16.5h6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',

  // --- 设备 ---
  apple:
    '<path d="M16.5 3c.1 1-.3 2-1 2.7-.7.8-1.8 1.4-2.8 1.3-.1-1 .4-2 1-2.7.7-.8 1.9-1.3 2.8-1.3zM19.5 16.9c-.5 1.1-.7 1.6-1.3 2.6-.9 1.4-2.1 3.1-3.6 3.1-1.3 0-1.7-.9-3.5-.9s-2.2.9-3.5.9c-1.5 0-2.6-1.6-3.5-2.9-2.4-3.5-2.7-7.6-1.2-9.8 1.1-1.6 2.8-2.5 4.4-2.5 1.7 0 2.7 1 4.1 1 1.3 0 2.1-1 4.1-1 1.5 0 3 .8 4.1 2.2-3.6 2-3 7.1 0 7.3z" fill="currentColor"/>',
  "phone-ios":
    '<rect x="7" y="2.5" width="10" height="19" rx="2.4" stroke="currentColor" stroke-width="1.6"/><path d="M10.5 5h3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="12" cy="18" r="1.2" fill="currentColor"/>',
  "phone-android":
    '<rect x="7" y="2.5" width="10" height="19" rx="2.4" stroke="currentColor" stroke-width="1.6"/><path d="M10 12l1.6 1.6L14.8 10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  linux:
    '<path d="M12 2.8c-3.4 0-5.6 2.5-5.6 5.9 0 2.6 1.5 4.3 1.5 6.6 0 1.2-.5 2-.5 2.9 0 1.6 1.2 2.4 2.3 2.6.2 1 .9 1.6 2.3 1.6s2.1-.6 2.3-1.6c1.1-.2 2.3-1 2.3-2.6 0-.9-.5-1.7-.5-2.9 0-2.3 1.5-4 1.5-6.6 0-3.4-2.2-5.9-5.6-5.9z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M9.5 9.5h5M9.5 12.5h5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
  tv: '<rect x="3" y="5" width="18" height="11" rx="2" stroke="currentColor" stroke-width="1.6"/><path d="M7 19.5h10M12 16v3.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M9.5 10.5l2 1.5-2 1.5v-3z" fill="currentColor"/>',

  // --- 通用 ---
  check: '<path d="M5 13l4 4L19 7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  "arrow-right":
    '<path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  "chevron-down":
    '<path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
};

const inner = computed(() => icons[props.name] || "");
</script>