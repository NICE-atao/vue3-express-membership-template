<template>
  <div class="notice-bar" v-if="notice" role="status">
    <div class="container notice-inner">
      <span class="notice-icon" aria-hidden="true">📢</span>
      <span class="notice-text">{{ notice }}</span>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted } from "vue";
import {
  siteSettings,
  loadSiteSettings,
} from "../composables/useSiteContent.js";

// 站点公告：后台「站点设置」页编辑，留空则不显示
const notice = computed(() => siteSettings.value.notice || "");

onMounted(() => loadSiteSettings());
</script>