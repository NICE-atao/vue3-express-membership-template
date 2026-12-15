<template>
  <div class="dashboard-page">
    <Navbar />

    <div class="dashboard-wrap">
      <!-- 欢迎区 -->
      <div class="dash-header" v-reveal>
        <div>
          <h1>会员中心</h1>
          <p class="dash-email">
            欢迎回来，<strong>{{ user?.email }}</strong>
          </p>
        </div>
        <div class="dash-header-actions">
          <router-link to="/tickets" class="btn btn-outline">我的工单</router-link>
          <button class="btn btn-outline" @click="handleLogout">退出登录</button>
        </div>
      </div>

      <!-- 当前订阅状态 -->
      <div class="sub-card" v-reveal :class="activeSubscription ? 'active' : ''">
        <div class="sub-status">
          <span class="sub-dot" :class="activeSubscription ? 'on' : 'off'"></span>
          <template v-if="activeSubscription">
            <h2>订阅生效中</h2>
            <p>
              当前套餐：<strong>{{ activeSubscription.planName }}</strong>
              · 支付于 {{ formatTime(activeSubscription.paidAt) }}
            </p>
            <p class="sub-expiry" :class="{ warning: remainingDays !== null && remainingDays <= 7 }" v-if="activeSubscription.expiresAt">
              有效期至 {{ formatTime(activeSubscription.expiresAt) }}
              <template v-if="remainingDays !== null">（剩余 {{ remainingDays }} 天）</template>
            </p>
          </template>
          <template v-else>
            <h2>尚未订阅</h2>
            <p>选择一个套餐开启你的全球加速之旅</p>
          </template>
        </div>
        <div class="sub-badge" v-if="activeSubscription">
          <span>✓ 已支付</span>
        </div>
      </div>

      <!-- 选择套餐 -->
      <section class="dash-section" v-reveal>
        <h2 class="dash-section-title">选择套餐</h2>

        <!-- 优惠券 -->
        <div class="coupon-bar">
          <input
            v-model.trim="couponCode"
            type="text"
            class="admin-input"
            placeholder="输入优惠券码（可选）"
            @change="checkCoupon"
          />
          <span class="coupon-hint" :class="couponCheck?.ok ? 'ok' : couponChecked && !couponCheck?.ok ? 'err' : ''" v-if="couponChecked">
            <template v-if="couponCheck?.ok">✓ 可用：立减 ¥{{ couponCheck.discount }}，应付 ¥{{ couponCheck.finalAmount }}</template>
            <template v-else>✗ {{ couponCheck?.error || "优惠券不可用" }}</template>
          </span>
          <span class="coupon-hint" v-else-if="couponCode">输入后自动校验</span>
        </div>

        <div class="dash-plans">
          <div
            class="dash-plan"
            :class="{ featured: plan.featured }"
            v-for="plan in plans"
            :key="plan.id"
          >
            <span class="dash-plan-badge" v-if="plan.badge">{{ plan.badge }}</span>
            <h3>{{ plan.name }}</h3>
            <div class="dash-plan-price">
              <span class="currency">¥</span>{{ plan.price
              }}<span class="period">{{ plan.period }}</span>
            </div>
            <ul class="dash-plan-features">
              <li v-for="f in plan.features" :key="f">{{ f }}</li>
            </ul>
            <button
              class="btn btn-block"
              :class="plan.featured ? 'btn-primary' : 'btn-outline'"
              :disabled="payingId !== null"
              @click="buyPlan(plan)"
            >
              {{ buttonText(plan) }}
            </button>
          </div>
        </div>
        <p class="dash-message" :class="messageType" v-if="message">{{ message }}</p>
      </section>

      <!-- 我的订单 -->
      <section class="dash-section" v-reveal>
        <h2 class="dash-section-title">我的订单</h2>
        <div class="orders-table" v-if="orders.length">
          <div class="orders-row orders-head">
            <span>订单号</span>
            <span>套餐</span>
            <span>金额</span>
            <span>状态</span>
            <span>时间</span>
            <span>操作</span>
          </div>
          <div class="orders-row" v-for="order in orders" :key="order.id">
            <span class="order-id">#{{ order.id }}</span>
            <span>{{ order.planName }}</span>
            <span>
              <s class="order-orig" v-if="order.discountAmount > 0">¥{{ (order.amount + order.discountAmount).toFixed(2) }}</s>
              ¥{{ order.amount }}
            </span>
            <span>
              <span class="order-status" :class="order.status">
                {{ statusText(order.status) }}
              </span>
            </span>
            <span class="order-time">{{ formatTime(order.createdAt) }}</span>
            <span>
              <button
                class="btn-link"
                v-if="order.status === 'pending'"
                :disabled="payingId !== null"
                @click="payOrder(order)"
              >
                去支付
              </button>
              <span class="order-dash" v-else>—</span>
            </span>
          </div>
        </div>
        <p class="orders-empty" v-else>暂无订单，选择一个套餐开始吧。</p>
      </section>

      <!-- 邀请返佣 -->
      <section class="dash-section" v-reveal v-if="referral">
        <h2 class="dash-section-title">邀请返佣</h2>
        <div class="referral-card">
          <div class="referral-stats">
            <div class="referral-stat">
              <span class="referral-stat-value">{{ referral.invitedCount }}</span>
              <span class="referral-stat-label">已邀请人数</span>
            </div>
            <div class="referral-stat">
              <span class="referral-stat-value">¥{{ (referral.totalCommission || 0).toFixed(2) }}</span>
              <span class="referral-stat-label">累计佣金</span>
            </div>
            <div class="referral-stat">
              <span class="referral-stat-value">{{ Math.round(referral.rate * 100) }}%</span>
              <span class="referral-stat-label">返佣比例</span>
            </div>
          </div>

          <div class="referral-code-row">
            <div class="referral-code">
              <span class="referral-code-label">我的邀请码</span>
              <strong>{{ referral.referralCode }}</strong>
            </div>
            <button class="btn btn-outline btn-sm" @click="copyInviteLink">
              {{ copied ? "已复制 ✓" : "复制邀请链接" }}
            </button>
          </div>
          <p class="referral-tip">
            好友通过你的链接注册后，其每笔订单实付金额的 {{ Math.round(referral.rate * 100) }}% 将作为佣金返还给你。
          </p>

          <div class="referral-list" v-if="referral.commissions.length">
            <div class="referral-list-title">佣金明细</div>
            <div class="referral-item" v-for="c in referral.commissions" :key="c.id">
              <span>来自 <strong>{{ c.refereeEmail }}</strong></span>
              <span class="referral-amount">+¥{{ c.amount.toFixed(2) }}</span>
              <span class="muted">{{ formatTime(c.createdAt) }}</span>
            </div>
          </div>
        </div>
      </section>
      <!-- 账号安全 -->
      <section class="dash-section" v-reveal>
        <h2 class="dash-section-title">账号安全</h2>
        <div class="admin-panel admin-panel-form">
          <form @submit.prevent="changePassword">
            <div class="form-group">
              <label>当前密码</label>
              <input v-model="pwForm.current" type="password" required autocomplete="current-password" />
            </div>
            <div class="form-row">
              <div class="form-group">
                <label>新密码</label>
                <input v-model="pwForm.next" type="password" required minlength="6" autocomplete="new-password" />
              </div>
              <div class="form-group">
                <label>确认新密码</label>
                <input v-model="pwForm.confirm" type="password" required minlength="6" autocomplete="new-password" />
              </div>
            </div>
            <div class="admin-modal-actions" style="justify-content: flex-start">
              <button type="submit" class="btn btn-primary" :disabled="pwSaving">
                {{ pwSaving ? "修改中…" : "修改密码" }}
              </button>
            </div>
            <p class="admin-message" :class="pwMsgType" v-if="pwMessage">{{ pwMessage }}</p>
          </form>
        </div>
      </section>
    </div>

    <Footer />
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from "vue";
import { useRouter } from "vue-router";
import Navbar from "../components/Navbar.vue";
import Footer from "../components/Footer.vue";
import { api } from "../api/client.js";
import { useAuth } from "../composables/useAuth.js";

const router = useRouter();
const { user, logout } = useAuth();

const plans = ref([]);
const orders = ref([]);
const payingId = ref(null);
const message = ref("");
const messageType = ref("info");

// 优惠券
const couponCode = ref("");
const couponChecked = ref(false);
const couponCheck = ref(null);

// 邀请返佣
const referral = ref(null);
const copied = ref(false);

// 当前生效订阅 = 最近一笔「未过期」的已支付订单
const activeSubscription = computed(() => {
  const now = Date.now();
  return (
    orders.value.find((o) => {
      if (o.status !== "paid") return false;
      if (!o.expiresAt) return true; // 无到期字段（历史数据）视为有效
      return new Date(o.expiresAt.replace(" ", "T") + "Z").getTime() > now;
    }) || null
  );
});

// 剩余天数（无到期字段则为 null）
const remainingDays = computed(() => {
  const sub = activeSubscription.value;
  if (!sub?.expiresAt) return null;
  const ms = new Date(sub.expiresAt.replace(" ", "T") + "Z").getTime() - Date.now();
  return Math.max(0, Math.ceil(ms / 86_400_000));
});

function statusText(status) {
  return { pending: "待支付", paid: "已支付", cancelled: "已取消", refunded: "已退款" }[status] || status;
}

function formatTime(t) {
  if (!t) return "—";
  // SQLite datetime('now') 为 UTC，转为本地可读格式
  const d = new Date(t.replace(" ", "T") + "Z");
  return d.toLocaleString("zh-CN", { hour12: false });
}

function buttonText(plan) {
  if (payingId.value === plan.id) return "处理中…";
  return "立即购买";
}

async function loadData() {
  try {
    const [plansData, ordersData, referralsData] = await Promise.all([
      api.plans(),
      api.myOrders(),
      api.myReferrals(),
    ]);
    plans.value = plansData.plans;
    orders.value = ordersData.orders;
    referral.value = referralsData;
  } catch (e) {
    message.value = e.message;
    messageType.value = "error";
  }
}

// 优惠券校验：针对最贵/推荐套餐试算（下单时后端会按实际套餐再校验）
async function checkCoupon() {
  couponChecked.value = false;
  couponCheck.value = null;
  if (!couponCode.value) return;

  // 用第一个套餐做实时试算展示（后端下单时按真实套餐校验）
  const targetPlan = plans.value.find((p) => p.featured) || plans.value[0];
  if (!targetPlan) return;

  try {
    couponCheck.value = await api.checkCoupon(couponCode.value, targetPlan.id);
    couponChecked.value = true;
  } catch (e) {
    couponCheck.value = { error: e.message };
    couponChecked.value = true;
  }
}

async function copyInviteLink() {
  if (!referral.value?.referralCode) return;
  const link = `${location.origin}/register?ref=${referral.value.referralCode}`;
  try {
    await navigator.clipboard.writeText(link);
    copied.value = true;
    setTimeout(() => (copied.value = false), 2000);
  } catch {
    // 剪贴板 API 不可用（如非 HTTPS），降级
    prompt("复制以下邀请链接：", link);
  }
}

async function buyPlan(plan) {
  message.value = "";
  payingId.value = plan.id;
  try {
    const { order } = await api.createOrder(plan.id, couponCode.value || undefined);
    // 模拟支付
    await api.payOrder(order.id);
    messageType.value = "success";
    const discountText = order.discount > 0 ? `（已用券抵扣 ¥${order.discount}）` : "";
    message.value = `套餐「${plan.name}」购买成功！${discountText}订阅已生效。`;
    couponCode.value = "";
    couponChecked.value = false;
    couponCheck.value = null;
    await loadData();
  } catch (e) {
    messageType.value = "error";
    message.value = e.message;
  } finally {
    payingId.value = null;
  }
}

async function payOrder(order) {
  message.value = "";
  payingId.value = order.id;
  try {
    await api.payOrder(order.id);
    messageType.value = "success";
    message.value = "支付成功！";
    await loadData();
  } catch (e) {
    messageType.value = "error";
    message.value = e.message;
  } finally {
    payingId.value = null;
  }
}

function handleLogout() {
  logout();
  router.push("/");
}

// ---------- 修改密码 ----------
const pwForm = ref({ current: "", next: "", confirm: "" });
const pwSaving = ref(false);
const pwMessage = ref("");
const pwMsgType = ref("info");

async function changePassword() {
  pwMessage.value = "";
  if (pwForm.value.next !== pwForm.value.confirm) {
    pwMsgType.value = "error";
    pwMessage.value = "两次输入的新密码不一致";
    return;
  }
  pwSaving.value = true;
  try {
    const res = await api.changePassword(pwForm.value.current, pwForm.value.next);
    pwMsgType.value = "success";
    pwMessage.value = res.message || "密码已修改";
    pwForm.value = { current: "", next: "", confirm: "" };
    // 改密后服务端已使所有旧 token 失效，稍作提示后跳转登录页重新登录
    setTimeout(() => {
      logout();
      router.push("/login");
    }, 1200);
  } catch (e) {
    pwMsgType.value = "error";
    pwMessage.value = e.message;
  } finally {
    pwSaving.value = false;
  }
}

onMounted(loadData);
</script>