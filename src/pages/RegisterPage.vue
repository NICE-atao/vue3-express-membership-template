<template>
  <div class="auth-page">
    <Navbar />
    <div class="auth-wrap">
      <div class="auth-card" v-reveal>
        <div class="auth-head">
          <h1>创建账号</h1>
          <p>注册精靈學院，开启全球加速之旅</p>
        </div>

        <form class="auth-form" @submit.prevent="handleSubmit">
          <p class="form-ref-hint" v-if="refCode">
            🎁 你正在通过邀请码 <strong>{{ refCode }}</strong> 注册，你的邀请人将获得返佣
          </p>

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
              autocomplete="new-password"
              placeholder="至少 6 位"
              minlength="6"
              required
            />
          </div>

          <div class="form-group">
            <label for="code">邮箱验证码</label>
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
                :disabled="codeCooldown > 0 || sendingCode"
                @click="sendCode"
              >
                {{
                  sendingCode
                    ? "发送中…"
                    : codeCooldown > 0
                    ? `${codeCooldown}s 后重发`
                    : "获取验证码"
                }}
              </button>
            </div>
            <p class="code-dev-hint" v-if="devCode">
              🛠 开发模式（未配置 SMTP）：验证码为
              <strong>{{ devCode }}</strong>
              <button type="button" class="btn-link" @click="code = devCode">自动填入</button>
            </p>
          </div>

          <div class="form-group">
            <label for="confirm">确认密码</label>
            <input
              id="confirm"
              v-model="confirm"
              type="password"
              autocomplete="new-password"
              placeholder="再次输入密码"
              required
            />
          </div>

          <p class="form-error" v-if="localError || error">{{ localError || error }}</p>

          <button class="btn btn-primary btn-block btn-lg" type="submit" :disabled="loading">
            {{ loading ? "注册中…" : "注册" }}
          </button>
        </form>

        <p class="auth-foot">
          已有账号？
          <router-link to="/login">直接登录</router-link>
        </p>
        <p class="auth-back">
          <router-link to="/">← 返回首页</router-link>
        </p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onUnmounted } from "vue";
import { useRouter, useRoute } from "vue-router";
import Navbar from "../components/Navbar.vue";
import { useAuth } from "../composables/useAuth.js";
import { api } from "../api/client.js";

const router = useRouter();
const route = useRoute();
const { register, loading, error } = useAuth();

// 邀请码（来自 ?ref=XXX 链接）
const refCode = ref(String(route.query.ref || "").trim().toUpperCase());

const email = ref("");
const password = ref("");
const confirm = ref("");
const localError = ref("");

// 邮箱验证码
const code = ref("");
const sendingCode = ref(false);
const codeCooldown = ref(0);
const devCode = ref(""); // 开发模式下后端直接返回的验证码
let cooldownTimer = null;

function startCooldown() {
  codeCooldown.value = 60;
  cooldownTimer = setInterval(() => {
    codeCooldown.value--;
    if (codeCooldown.value <= 0) clearInterval(cooldownTimer);
  }, 1000);
}

async function sendCode() {
  localError.value = "";
  if (!email.value || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value)) {
    localError.value = "请先填写有效的邮箱地址";
    return;
  }

  sendingCode.value = true;
  try {
    const data = await api.sendRegisterCode(email.value);
    devCode.value = data.devCode || "";
    startCooldown();
  } catch (e) {
    localError.value = e.message;
  } finally {
    sendingCode.value = false;
  }
}

onUnmounted(() => clearInterval(cooldownTimer));

async function handleSubmit() {
  localError.value = "";

  if (password.value !== confirm.value) {
    localError.value = "两次输入的密码不一致";
    return;
  }

  const ok = await register(email.value, password.value, refCode.value || undefined, code.value);
  if (ok) {
    router.push("/dashboard");
  }
}
</script>