/**
 * 路由配置
 * /          官网首页（营销页）
 * /login     登录
 * /register  注册
 * /dashboard 会员中心（需登录）
 * /admin     管理后台（需管理员角色）
 */
import { createRouter, createWebHistory } from "vue-router";
import { getToken, getRole } from "../api/client.js";

const routes = [
  {
    path: "/",
    name: "home",
    component: () => import("../pages/HomePage.vue"),
  },
  {
    path: "/login",
    name: "login",
    component: () => import("../pages/LoginPage.vue"),
    meta: { guestOnly: true },
  },
  {
    path: "/reset",
    name: "reset",
    component: () => import("../pages/ResetPage.vue"),
  },
  {
    path: "/register",
    name: "register",
    component: () => import("../pages/RegisterPage.vue"),
    meta: { guestOnly: true },
  },
  {
    path: "/dashboard",
    name: "dashboard",
    component: () => import("../pages/DashboardPage.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/tickets",
    name: "tickets",
    component: () => import("../pages/TicketsPage.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/tickets/:id",
    name: "ticket-detail",
    component: () => import("../pages/TicketDetailPage.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/admin",
    component: () => import("../layouts/AdminLayout.vue"),
    meta: { requiresAuth: true, requiresAdmin: true },
    children: [
      { path: "", name: "admin-dashboard", component: () => import("../pages/admin/DashboardPage.vue") },
      { path: "users", name: "admin-users", component: () => import("../pages/admin/UsersPage.vue") },
      { path: "orders", name: "admin-orders", component: () => import("../pages/admin/OrdersPage.vue") },
      { path: "plans", name: "admin-plans", component: () => import("../pages/admin/PlansPage.vue") },
      { path: "coupons", name: "admin-coupons", component: () => import("../pages/admin/CouponsPage.vue") },
      { path: "tickets", name: "admin-tickets", component: () => import("../pages/admin/TicketsPage.vue") },
      { path: "tickets/:id", name: "admin-ticket-detail", component: () => import("../pages/admin/TicketDetailPage.vue") },
      { path: "commissions", name: "admin-commissions", component: () => import("../pages/admin/CommissionsPage.vue") },
      { path: "logs", name: "admin-logs", component: () => import("../pages/admin/LogsPage.vue") },
      { path: "export", name: "admin-export", component: () => import("../pages/admin/ExportPage.vue") },
      { path: "content", name: "admin-content", component: () => import("../pages/admin/ContentPage.vue") },
      { path: "settings", name: "admin-settings", component: () => import("../pages/admin/SettingsPage.vue") },
    ],
  },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, _from, saved) {
    if (saved) return saved;
    if (to.hash) return { el: to.hash, behavior: "smooth" };
    return { top: 0 };
  },
});

// 路由守卫
router.beforeEach((to) => {
  const loggedIn = !!getToken();
  const isAdmin = getRole() === "admin";

  // 管理后台：需登录 + 管理员角色
  if (to.matched.some((r) => r.meta.requiresAdmin)) {
    if (!loggedIn) return { name: "login", query: { redirect: to.fullPath } };
    if (!isAdmin) return { name: "dashboard" };
  }

  // 需要登录的页面
  if (to.meta.requiresAuth && !loggedIn) {
    return { name: "login", query: { redirect: to.fullPath } };
  }

  // 已登录用户不再显示登录/注册页
  if (to.meta.guestOnly && loggedIn) {
    return { name: "dashboard" };
  }

  return true;
});

export default router;