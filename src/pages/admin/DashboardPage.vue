<template>
  <div>
    <h1 class="admin-page-title">仪表盘</h1>

    <div class="stat-cards" v-if="stats">
      <div class="stat-card">
        <span class="stat-card-label">用户总数</span>
        <span class="stat-card-value">{{ stats.userCount }}</span>
        <span class="stat-card-sub">近 7 天新增 {{ stats.newUsers }}</span>
      </div>
      <div class="stat-card">
        <span class="stat-card-label">订单总数</span>
        <span class="stat-card-value">{{ stats.orderCount }}</span>
        <span class="stat-card-sub">待支付 {{ stats.pendingCount }}</span>
      </div>
      <div class="stat-card">
        <span class="stat-card-label">累计营收</span>
        <span class="stat-card-value">¥{{ stats.revenue.toFixed(2) }}</span>
        <span class="stat-card-sub">已支付 {{ stats.paidCount }} 笔</span>
      </div>
    </div>

    <div class="admin-panel">
      <div class="admin-panel-head">
        <h2>最近订单</h2>
        <router-link to="/admin/orders" class="admin-link">查看全部 →</router-link>
      </div>
      <div class="admin-table" v-if="recentOrders.length">
        <div class="admin-tr admin-th">
          <span>订单号</span><span>用户</span><span>套餐</span><span>金额</span><span>状态</span><span>时间</span>
        </div>
        <div class="admin-tr" v-for="o in recentOrders" :key="o.id">
          <span class="mono">#{{ o.id }}</span>
          <span>{{ o.email }}</span>
          <span>{{ o.plan_name }}</span>
          <span>¥{{ o.amount }}</span>
          <span><span class="badge" :class="o.status">{{ statusText(o.status) }}</span></span>
          <span class="muted">{{ formatTime(o.created_at) }}</span>
        </div>
      </div>
      <p class="admin-empty" v-else>暂无订单</p>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from "vue";
import { api } from "../../api/client.js";
import { statusText, formatTime } from "../../utils/format.js";

const stats = ref(null);
const recentOrders = ref([]);

onMounted(async () => {
  try {
    const data = await api.adminStats();
    stats.value = data.stats;
    recentOrders.value = data.recentOrders;
  } catch (e) {
    console.error(e);
  }
});
</script>