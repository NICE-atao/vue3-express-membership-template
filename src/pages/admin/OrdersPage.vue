<template>
  <div>
    <h1 class="admin-page-title">订单管理</h1>

    <div class="admin-toolbar">
      <select v-model="statusFilter" class="admin-input" @change="load(1)">
        <option value="">全部状态</option>
        <option value="pending">待支付</option>
        <option value="paid">已支付</option>
        <option value="cancelled">已取消</option>
        <option value="refunded">已退款</option>
      </select>
      <button class="btn btn-outline btn-sm" @click="load(1)">刷新</button>
    </div>

    <div class="admin-panel">
      <div class="admin-table" v-if="orders.length">
        <div class="admin-tr admin-th orders-grid">
          <span>订单号</span><span>用户</span><span>套餐</span><span>金额</span><span>状态</span><span>创建时间</span><span>操作</span>
        </div>
        <div class="admin-tr orders-grid" v-for="o in orders" :key="o.id">
          <span class="mono">#{{ o.id }}</span>
          <span class="ellipsis">{{ o.email }}</span>
          <span>{{ o.plan_name }}</span>
          <span>{{ formatMoney(o.amount) }}</span>
          <span><span class="badge" :class="o.status">{{ statusText(o.status) }}</span></span>
          <span class="muted">{{ formatTime(o.created_at) }}</span>
          <span class="admin-actions">
            <button class="btn-link" v-if="o.status === 'pending'" @click="setStatus(o, 'paid')">标记已支付</button>
            <button class="btn-link" v-if="o.status === 'paid'" @click="setStatus(o, 'refunded')">退款</button>
            <button class="btn-link danger" v-if="o.status === 'pending'" @click="setStatus(o, 'cancelled')">取消</button>
            <span class="muted" v-if="o.status === 'refunded' || o.status === 'cancelled'">—</span>
          </span>
        </div>
      </div>
      <p class="admin-empty" v-else>没有匹配的订单</p>

      <div class="admin-pagination" v-if="total > limit">
        <button class="btn btn-outline btn-sm" :disabled="page <= 1" @click="load(page - 1)">上一页</button>
        <span>第 {{ page }} / {{ totalPages }} 页 · 共 {{ total }} 条</span>
        <button class="btn btn-outline btn-sm" :disabled="page >= totalPages" @click="load(page + 1)">下一页</button>
      </div>
    </div>

    <p class="admin-message" :class="messageType" v-if="message">{{ message }}</p>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from "vue";
import { api } from "../../api/client.js";
import { statusText, formatTime, formatMoney } from "../../utils/format.js";

const orders = ref([]);
const statusFilter = ref("");
const page = ref(1);
const limit = 20;
const total = ref(0);
const message = ref("");
const messageType = ref("info");

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / limit)));

async function load(p = 1) {
  page.value = p;
  try {
    const params = { page: p, limit };
    if (statusFilter.value) params.status = statusFilter.value;
    const data = await api.adminOrders(params);
    orders.value = data.orders;
    total.value = data.total;
  } catch (e) {
    message.value = e.message;
    messageType.value = "error";
  }
}

async function setStatus(order, status) {
  const labels = { paid: "标记为已支付", refunded: "退款", cancelled: "取消" };
  if (!confirm(`确定对订单 #${order.id} 执行「${labels[status]}」？`)) return;
  message.value = "";
  try {
    await api.adminUpdateOrder(order.id, { status });
    messageType.value = "success";
    message.value = "操作成功";
    await load(page.value);
  } catch (e) {
    messageType.value = "error";
    message.value = e.message;
  }
}

onMounted(() => load(1));
</script>