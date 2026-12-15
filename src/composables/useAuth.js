/**
 * 鉴权状态管理（全局单例）
 * 管理 token、当前用户，提供 login / register / logout
 */
import { ref, computed } from "vue";
import { api, setToken, setRole, getToken } from "../api/client.js";

// 模块级单例状态（所有组件共享）
const token = ref(getToken());
const user = ref(null);
const loading = ref(false);
const error = ref("");

const isLoggedIn = computed(() => !!token.value && !!user.value);
const isAdmin = computed(() => user.value?.role === "admin");

// 从后端拉取当前用户信息
async function fetchMe() {
  if (!token.value) {
    user.value = null;
    return;
  }
  try {
    const data = await api.me();
    user.value = data.user;
    setRole(data.user.role);
  } catch {
    // token 失效则清除
    token.value = "";
    user.value = null;
    setToken("");
  }
}

async function login(email, password) {
  loading.value = true;
  error.value = "";
  try {
    const data = await api.login(email, password);
    token.value = data.token;
    user.value = data.user;
    setToken(data.token);
    setRole(data.user.role);
    return true;
  } catch (e) {
    error.value = e.message;
    return false;
  } finally {
    loading.value = false;
  }
}

async function register(email, password, ref, code) {
  loading.value = true;
  error.value = "";
  try {
    const data = await api.register(email, password, ref, code);
    token.value = data.token;
    user.value = data.user;
    setToken(data.token);
    setRole(data.user.role);
    return true;
  } catch (e) {
    error.value = e.message;
    return false;
  } finally {
    loading.value = false;
  }
}

function logout() {
  token.value = "";
  user.value = null;
  setToken("");
  setRole("");
}

// 应用启动时尝试恢复登录态
fetchMe();

export function useAuth() {
  return {
    token,
    user,
    loading,
    error,
    isLoggedIn,
    isAdmin,
    login,
    register,
    logout,
    fetchMe,
  };
}