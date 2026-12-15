<template>
  <div class="auth-page">
    <Navbar />
    <div class="auth-wrap">
      <div class="auth-card" v-reveal>
        <div class="auth-head">
          <h1>欢迎回来</h1>
          <p>登录你的精靈學院会员中心</p>
        </div>

        <form class="auth-form" @submit.prevent="handleSubmit">
          <div class="form-group">
            <label for="email">邮箱</label>
            <input
              id="email"
              v-model="email"
              type="email"
              autocomplete="email"
              placeholder="you@example.com"
              required
            />
          </div>

          <div class="form-group">
            <label for="password">密码</label>
            <input
              id="password"
              v-model="password"
              type="password"
              autocomplete="current-password"
              placeholder="••••••••"
              required
            />
          </div>

          <p class="form-error" v-if="error">{{ error }}</p>

          <button class="btn btn-primary btn-block btn-lg" type="submit" :disabled="loading">
            {{ loading ? "登录中…" : "登录" }}
          </button>
        </form>

        <p class="auth-foot">
          还没有账号？
          <router-link to="/register">立即注册</router-link>
          ·
          <router-link to="/reset">忘记密码？</router-link>
        </p>
        <p class="auth-back">
          <router-link to="/">← 返回首页</router-link>
        </p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import Navbar from "../components/Navbar.vue";
import { useAuth } from "../composables/useAuth.js";

const route = useRoute();
const router = useRouter();
const { login, loading, error } = useAuth();

const email = ref("");
const password = ref("");

async function handleSubmit() {
  const ok = await login(email.value, password.value);
  if (ok) {
    const redirect = route.query.redirect || "/dashboard";
    router.push(redirect);
  }
}

// 清除旧错误
watch([email, password], () => {
  if (error.value) error.value = "";
});
</script>