<template>
  <header class="navbar" :class="{ scrolled: isScrolled }">
    <div class="container nav-inner">
      <router-link to="/" class="brand" :aria-label="brandName + ' 首页'">
        <span class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path
              d="M12 2L3 7v10l9 5 9-5V7l-9-5z"
              stroke="url(#lg)"
              stroke-width="1.6"
              stroke-linejoin="round"
            />
            <path
              d="M12 7l-4.5 2.6v5.2L12 17.4l4.5-2.6V9.6L12 7z"
              fill="url(#lg)"
              opacity="0.25"
            />
            <circle cx="12" cy="12" r="2.4" fill="url(#lg)" />
          </svg>
        </span>
        <span class="brand-text">
          <strong>{{ brandName }}</strong>
          <em>{{ brandNameEn }}</em>
        </span>
      </router-link>

      <nav
        class="nav-links"
        :class="{ open: menuOpen }"
        aria-label="主导航"
      >
        <a
          v-for="link in navLinks"
          :key="link.href"
          :href="link.href"
          @click.prevent="goTo(link.href)"
          >{{ link.label }}</a
        >
      </nav>

      <div class="nav-actions">
        <template v-if="isLoggedIn">
          <router-link v-if="isAdmin" to="/admin" class="btn btn-ghost">管理后台</router-link>
          <router-link to="/dashboard" class="btn btn-ghost">会员中心</router-link>
          <button class="btn btn-primary" @click="handleLogout">退出登录</button>
        </template>
        <template v-else>
          <router-link to="/login" class="btn btn-ghost">登录会员中心</router-link>
          <router-link to="/register" class="btn btn-primary">立即开始</router-link>
        </template>
      </div>

      <button
        class="nav-toggle"
        :class="{ open: menuOpen }"
        :aria-expanded="String(menuOpen)"
        :aria-label="menuOpen ? '关闭菜单' : '打开菜单'"
        @click="toggleMenu"
      >
        <span></span><span></span><span></span>
      </button>
    </div>
  </header>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from "vue";
import { useRoute, useRouter } from "vue-router";
import { brand, navLinks } from "../data/site.js";
import { useAuth } from "../composables/useAuth.js";
import { siteSettings, loadSiteSettings } from "../composables/useSiteContent.js";

const route = useRoute();
const router = useRouter();
const { isLoggedIn, isAdmin, logout } = useAuth();

// 站名从「站点设置」动态读取（后台可改），兜底用 site.js
const brandName = computed(
  () => siteSettings.value.site_name || brand.name
);
const brandNameEn = computed(
  () => siteSettings.value.site_name_en || brand.nameEn
);

const isScrolled = ref(false);
const menuOpen = ref(false);

function onScroll() {
  isScrolled.value = window.scrollY > 24;
}

function toggleMenu() {
  menuOpen.value = !menuOpen.value;
}

function closeMenu() {
  menuOpen.value = false;
}

function goTo(hash) {
  closeMenu();
  if (route.name === "home") {
    const el = document.querySelector(hash);
    if (el) el.scrollIntoView({ behavior: "smooth" });
  } else {
    router.push({ path: "/", hash });
  }
}

function handleLogout() {
  logout();
  closeMenu();
  router.push("/");
}

onMounted(() => {
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  loadSiteSettings();
});

onUnmounted(() => {
  window.removeEventListener("scroll", onScroll);
});
</script>