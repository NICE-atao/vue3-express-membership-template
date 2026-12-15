<template>
  <div class="auth-page">
    <Navbar />
    <div class="auth-wrap">
      <div class="auth-card" v-reveal>
        <div class="auth-head">
          <h1>重置密码</h1>
          <p>通过邮箱验证码重置你的密码</p>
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
            <label for="code">验证码</label>
            <div class="code-row">
              <input
                id="code"
                v-model="code"
                type="text"
                inputmode="numeric"
                maxlength="6"
                placeholder="6 位验证码"
                required
              />
              <button
                type="button"
                class="btn btn-outline btn-sm code-btn"
                :disabled="cooldown > 0 || sending"
                @click="sendCode"
              >
                {{ sending ? "发送中…" : cooldown > 0 ? `${cooldown}s 后重发` : "获取验证码" }}
              </button>
            </div>
            <p class="code-dev-hint" v-if="devCode">
              🛠 开发模式（未配置 SMTP）：验证码为
              <strong>{{ devCode }}</strong>
              <button type="button" class="btn-link" @click="code = devCode">自动填入</button>
            </p>
          </div>

          <div class="form-group">
            <label for="pw">新密码</label>
            <input
              id="pw"
              v-model="password"
              type="password"
              autocomplete="new-password"
              placeholder="至少 6 位"
              minlength="6"
              required
            />
          </div>

          <p class="form-error" v-if="localError || error">{{ localError || error }}</p>

          <button class="btn btn-primary btn-block btn-lg" type="submit" :disabled="loading">
            {{ loading ? "重置中…" : "重置密码" }}
          </button>
        </form>

        <p class="auth-back">
          <router-link to="/login">← 返回登录</router-link>
        </p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onUnmounted } from "vue";
import { useRouter } from "vue-router";
import Navbar from "../components/Navbar.vue";
import { api } from "../api/client.js";

const router = useRouter();

const email = ref("");
const code = ref("");
const password = ref("");
const localError = ref("");
const loading = ref(false);
const error = ref("");

const sending = ref(false);
const cooldown = ref(0);
const devCode = ref("");
let timer = null;

function startCooldown() {
  cooldown.value = 60;
  timer = setInterval(() => {
    cooldown.value--;
    if (cooldown.value <= 0) clearInterval(timer);
  }, 1000);
}

onUnmounted(() => clearInterval(timer));

async function sendCode() {
  localError.value = "";
  if (!email.value || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value)) {
    localError.value = "请先填写有效的邮箱地址";
    return;
  }
  sending.value = true;
  try {
    const data = await api.forgotCode(email.value);
    devCode.value = data.devCode || "";
    startCooldown();
  } catch (e) {
    localError.value = e.message;
  } finally {
    sending.value = false;
  }
}

async function handleSubmit() {
  localError.value = "";
  loading.value = true;
  error.value = "";
  try {
    await api.resetPassword(email.value, code.value, password.value);
    router.push("/login");
  } catch (e) {
    error.value = e.message;
  } finally {
    loading.value = false;
  }
}
</script>