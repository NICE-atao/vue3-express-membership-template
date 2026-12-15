<template>
  <div class="admin-layout">
    <!-- 侧边栏 -->
    <aside class="admin-sidebar" :class="{ open: sidebarOpen }">
      <div class="admin-brand">
        <router-link to="/" class="brand">
          <span class="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path
                d="M12 2L3 7v10l9 5 9-5V7l-9-5z"
                stroke="url(#lg)"
                stroke-width="1.6"
                stroke-linejoin="round"
              />
              <circle cx="12" cy="12" r="2.4" fill="url(#lg)" />
            </svg>
          </span>
          <span class="brand-text">
            <strong>管理后台</strong>
            <em>Admin Panel</em>
          </span>
        </router-link>
      </div>

      <nav class="admin-nav">
        <router-link
          v-for="item in navItems"
          :key="item.to"
          :to="item.to"
          class="admin-nav-item"
          active-class="active"
          @click="sidebarOpen = false"
        >
          <span class="admin-nav-icon" v-html="item.icon"></span>
          <span>{{ item.label }}</span>
        </router-link>
      </nav>

      <div class="admin-sidebar-foot">
        <router-link to="/" class="admin-back">← 返回网站</router-link>
      </div>
    </aside>

    <!-- 主内容区 -->
    <div class="admin-main">
      <header class="admin-topbar">
        <button class="admin-menu-btn" @click="sidebarOpen = !sidebarOpen" aria-label="菜单">
          <span></span><span></span><span></span>
        </button>
        <div class="admin-topbar-right">
          <span class="admin-user">{{ user?.email }}</span>
          <button class="btn btn-outline btn-sm" @click="handleLogout">退出</button>
        </div>
      </header>

      <main class="admin-content">
        <router-view />
      </main>
    </div>

    <!-- 移动端遮罩 -->
    <div
      class="admin-overlay"
      v-if="sidebarOpen"
      @click="sidebarOpen = false"
    ></div>
  </div>
</template>

<script setup>
import { ref } from "vue";
import { useRouter } from "vue-router";
import { useAuth } from "../composables/useAuth.js";

const router = useRouter();
const { user, logout } = useAuth();
const sidebarOpen = ref(false);

const navItems = [
  { to: "/admin", label: "仪表盘", icon: '<svg viewBox="0 0 24 24" fill="none"><rect x="3" y="3" width="8" height="8" rx="2" stroke="currentColor" stroke-width="1.7"/><rect x="13" y="3" width="8" height="5" rx="2" stroke="currentColor" stroke-width="1.7"/><rect x="13" y="10" width="8" height="11" rx="2" stroke="currentColor" stroke-width="1.7"/><rect x="3" y="13" width="8" height="8" rx="2" stroke="currentColor" stroke-width="1.7"/></svg>' },
  { to: "/admin/users", label: "用户管理", icon: '<svg viewBox="0 0 24 24" fill="none"><circle cx="9" cy="8" r="3.5" stroke="currentColor" stroke-width="1.7"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M16 4.5a3.5 3.5 0 010 7M17 14c2.5.5 4 2.9 4 6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>' },
  { to: "/admin/orders", label: "订单管理", icon: '<svg viewBox="0 0 24 24" fill="none"><path d="M4 7h16l-1.5 12.5a2 2 0 01-2 1.5H7.5a2 2 0 01-2-1.5L4 7z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M8 7V5.5a4 4 0 018 0V7" stroke="currentColor" stroke-width="1.7"/></svg>' },
  { to: "/admin/plans", label: "套餐管理", icon: '<svg viewBox="0 0 24 24" fill="none"><rect x="3" y="6" width="18" height="13" rx="2.5" stroke="currentColor" stroke-width="1.7"/><path d="M3 10.5h18" stroke="currentColor" stroke-width="1.7"/><path d="M7 15h4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>' },
  { to: "/admin/coupons", label: "优惠券", icon: '<svg viewBox="0 0 24 24" fill="none"><path d="M3 8.5a2 2 0 002-2h14a2 2 0 002 2v1.7a1.8 1.8 0 000 3.6v1.7a2 2 0 00-2 2H5a2 2 0 00-2-2v-1.7a1.8 1.8 0 000-3.6V8.5z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M9.5 12h5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-dasharray="1.5 2.5"/></svg>' },
  { to: "/admin/tickets", label: "工单管理", icon: '<svg viewBox="0 0 24 24" fill="none"><path d="M4 5h16v10.5a1.5 1.5 0 01-1.5 1.5H8l-4 3.5V5z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M8 9.5h8M8 12.5h5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>' },
  { to: "/admin/commissions", label: "返佣记录", icon: '<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.7"/><path d="M9 9.5l3 3.5 3-3.5M12 13v4M9.5 14.5h5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>' },
  { to: "/admin/logs", label: "操作日志", icon: '<svg viewBox="0 0 24 24" fill="none"><rect x="4" y="3" width="16" height="18" rx="2.5" stroke="currentColor" stroke-width="1.7"/><path d="M8 8h8M8 12h8M8 16h5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>' },
  { to: "/admin/export", label: "数据导出", icon: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 3v11m0 0l-4-4m4 4l4-4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 17v2.5A1.5 1.5 0 005.5 21h13a1.5 1.5 0 001.5-1.5V17" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>' },
  { to: "/admin/content", label: "官网内容", icon: '<svg viewBox="0 0 24 24" fill="none"><rect x="3" y="4" width="18" height="16" rx="2.5" stroke="currentColor" stroke-width="1.7"/><path d="M7 9h10M7 13h10M7 17h6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>' },
  { to: "/admin/settings", label: "站点设置", icon: '<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.7"/><path d="M19.4 15a1.7 1.7 0 00.3 1.9l.1.1a2 2 0 11-2.9 2.9l-.1-.1a1.7 1.7 0 00-1.9-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1-1.6 1.7 1.7 0 00-1.9.3l-.1.1a2 2 0 11-2.9-2.9l.1-.1a1.7 1.7 0 00.3-1.9 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.6-1 1.7 1.7 0 00-.3-1.9l-.1-.1a2 2 0 112.9-2.9l.1.1a1.7 1.7 0 001.9.3H10a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.9-.3l.1-.1a2 2 0 112.9 2.9l-.1.1a1.7 1.7 0 00-.3 1.9V10a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" stroke="currentColor" stroke-width="1.4"/></svg>' },
];

function handleLogout() {
  logout();
  router.push("/");
}
</script>