<template>
  <div>
    <h1 class="admin-page-title">返佣记录</h1>

    <div class="stat-cards" v-if="loaded">
      <div class="stat-card">
        <span class="stat-card-label">返佣总笔数</span>
        <span class="stat-card-value">{{ total }}</span>
        <span class="stat-card-sub">全部邀请佣金记录</span>
      </div>
      <div class="stat-card">
        <span class="stat-card-label">累计发放佣金</span>
        <span class="stat-card-value">¥{{ totalAmount.toFixed(2) }}</span>
        <span class="stat-card-sub">按订单实付金额比例计算</span>
      </div>
    </div>

    <div class="admin-panel">
      <div class="admin-table" v-if="commissions.length">
        <div class="admin-tr admin-th commissions-grid">
          <span>#</span><span>邀请人</span><span>被邀请人</span><span>佣金</span><span>类型</span><span>时间</span>
        </div>
        <div class="admin-tr commissions-grid" v-for="c in commissions" :key="c.id">
          <span class="mono">{{ c.id }}</span>
          <span class="ellipsis">{{ c.referrerEmail }}</span>
          <span class="ellipsis">{{ c.refereeEmail }}</span>
          <span>+¥{{ c.amount.toFixed(2) }}</span>
          <span>{{ reasonText(c.reason) }}</span>
          <span class="muted">{{ formatTime(c.createdAt) }}</span>
        </div>
      </div>
      <p class="admin-empty" v-else>暂无返佣记录</p>

      <div class="admin-pagination" v-if="total > limit">
        <button class="btn btn-outline btn-sm" :disabled="page <= 1" @click="load(page - 1)">上一页</button>
        <span>第 {{ page }} / {{ totalPages }} 页 · 共 {{ total }} 条</span>
        <button class="btn btn-outline btn-sm" :disabled="page >= totalPages" @click="load(page + 1)">下一页</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from "vue";
import { api } from "../../api/client.js";
import { formatTime } from "../../utils/format.js";

const commissions = ref([]);
const total = ref(0);
const totalAmount = ref(0);
const page = ref(1);
const limit = 20;
const loaded = ref(false);

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / limit)));

function reasonText(reason) {
  return { order: "订单返佣", signup: "注册奖励", manual: "人工发放" }[reason] || reason;
}

async function load(p = 1) {
  page.value = p;
  try {
    const data = await api.adminCommissions({ page: p, limit });
    commissions.value = data.commissions;
    total.value = data.total;
    totalAmount.value = data.totalAmount;
    loaded.value = true;
  } catch (e) {
    console.error(e);
  }
}

onMounted(() => load(1));
</script>