/**
 * API 客户端 - 封装对后端的 fetch 请求
 * 自动携带 JWT token，统一处理错误
 */

const BASE = "/api";

export function getToken() {
  return localStorage.getItem("jingling_token") || "";
}

export function setToken(token) {
  if (token) {
    localStorage.setItem("jingling_token", token);
  } else {
    localStorage.removeItem("jingling_token");
    localStorage.removeItem("jingling_role");
  }
}

export function setRole(role) {
  if (role) {
    localStorage.setItem("jingling_role", role);
  } else {
    localStorage.removeItem("jingling_role");
  }
}

export function getRole() {
  return localStorage.getItem("jingling_role") || "";
}

async function request(path, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };

  const token = getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(BASE + path, {
    ...options,
    headers,
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    // 非 JSON 响应
  }

  if (!res.ok) {
    const message = (data && data.error) || `请求失败 (${res.status})`;
    throw new Error(message);
  }

  return data;
}

export const api = {
  // 认证
  register: (email, password, ref, code) =>
    request("/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, ref: ref || undefined, code: code || undefined }),
    }),

  sendRegisterCode: (email) =>
    request("/auth/send-code", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),

  // ===== 密码管理 =====
  changePassword: (currentPassword, newPassword) =>
    request("/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  forgotCode: (email) =>
    request("/auth/forgot-code", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),

  resetPassword: (email, code, newPassword) =>
    request("/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ email, code, newPassword }),
    }),

  login: (email, password) =>
    request("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  me: () => request("/auth/me"),

  // 套餐
  plans: () => request("/plans"),

  settings: () => request("/settings"),

  // 订单
  createOrder: (planId, couponCode) =>
    request("/orders", {
      method: "POST",
      body: JSON.stringify({ planId, couponCode: couponCode || undefined }),
    }),

  myOrders: () => request("/orders/mine"),

  payOrder: (id) =>
    request(`/orders/${id}/pay`, { method: "POST" }),

  cancelOrder: (id) =>
    request(`/orders/${id}/cancel`, { method: "POST" }),

  // ===== 优惠券 / 邀请返佣 =====
  checkCoupon: (code, planId) =>
    request("/coupons/check", {
      method: "POST",
      body: JSON.stringify({ code, planId }),
    }),

  myReferrals: () => request("/referrals/mine"),

  // ===== 工单（用户端） =====
  tickets: () => request("/tickets"),

  createTicket: (subject, body) =>
    request("/tickets", {
      method: "POST",
      body: JSON.stringify({ subject, body }),
    }),

  ticket: (id) => request(`/tickets/${id}`),

  replyTicket: (id, body) =>
    request(`/tickets/${id}/reply`, {
      method: "POST",
      body: JSON.stringify({ body }),
    }),

  // ===== 站点内容（公开） =====
  homeContent: () => request("/content/home"),

  // ===== 管理员接口 =====
  adminStats: () => request("/admin/stats"),

  adminUsers: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/admin/users${qs ? "?" + qs : ""}`);
  },

  adminUpdateUser: (id, data) =>
    request(`/admin/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  adminOrders: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/admin/orders${qs ? "?" + qs : ""}`);
  },

  adminUpdateOrder: (id, data) =>
    request(`/admin/orders/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  adminPlans: () => request("/admin/plans"),

  adminCreatePlan: (data) =>
    request("/admin/plans", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  adminUpdatePlan: (id, data) =>
    request(`/admin/plans/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  adminDeletePlan: (id) =>
    request(`/admin/plans/${id}`, { method: "DELETE" }),

  adminSettings: () => request("/admin/settings"),

  adminUpdateSettings: (settings) =>
    request("/admin/settings", {
      method: "PUT",
      body: JSON.stringify({ settings }),
    }),

  adminHomeContent: () => request("/admin/content/home"),

  adminUpdateHomeContent: (content) =>
    request("/admin/content/home", {
      method: "PUT",
      body: JSON.stringify({ content }),
    }),

  // ===== 管理员：优惠券 / 返佣 / 工单 =====
  adminCoupons: () => request("/admin/coupons"),

  adminCreateCoupon: (data) =>
    request("/admin/coupons", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  adminUpdateCoupon: (id, data) =>
    request(`/admin/coupons/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  adminDeleteCoupon: (id) =>
    request(`/admin/coupons/${id}`, { method: "DELETE" }),

  adminCommissions: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/admin/commissions${qs ? "?" + qs : ""}`);
  },

  adminTickets: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/admin/tickets${qs ? "?" + qs : ""}`);
  },

  adminTicket: (id) => request(`/admin/tickets/${id}`),

  adminReplyTicket: (id, body) =>
    request(`/admin/tickets/${id}/reply`, {
      method: "POST",
      body: JSON.stringify({ body }),
    }),

  adminUpdateTicket: (id, status) =>
    request(`/admin/tickets/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),

  adminAuditLogs: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/admin/audit-logs${qs ? "?" + qs : ""}`);
  },
};

/**
 * 下载 CSV（带鉴权，blob 方式触发浏览器下载）
 * @param {"users"|"orders"|"commissions"|"tickets"} type
 */
export async function downloadCsv(type) {
  const res = await fetch(`${BASE}/admin/export/${type}`, {
    headers: { Authorization: "Bearer " + getToken() },
  });
  if (!res.ok) {
    let msg = `导出失败 (${res.status})`;
    try {
      const data = await res.json();
      if (data.error) msg = data.error;
    } catch {}
    throw new Error(msg);
  }
  const blob = await res.blob();
  const disposition = res.headers.get("Content-Disposition") || "";
  const match = disposition.match(/filename="?([^"]+)"?/);
  const filename = match ? match[1] : `${type}.csv`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}