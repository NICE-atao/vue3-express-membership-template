<template>
  <div>
    <h1 class="admin-page-title">工单管理</h1>

    <div class="admin-toolbar">
      <select v-model="statusFilter" class="admin-input" @change="load(1)">
        <option value="">全部状态</option>
        <option value="open">处理中</option>
        <option value="closed">已关闭</option>
      </select>
      <button class="btn btn-outline btn-sm" @click="load(1)">刷新</button>
    </div>

    <div class="admin-panel">
      <div class="admin-table" v-if="tickets.length">
        <div class="admin-tr admin-th tickets-admin-grid">
          <span>#</span><span>标题</span><span>用户</span><span>状态</span><span>消息数</span><span>更新时间</span><span>操作</span>
        </div>
        <div class="admin-tr tickets-admin-grid" v-for="t in tickets" :key="t.id">
          <span class="mono">{{ t.id }}</span>
          <span class="ellipsis">{{ t.subject }}</span>
          <span class="ellipsis">{{ t.userEmail }}</span>
          <span><span class="badge" :class="t.status === 'open' ? 'paid' : 'cancelled'">{{ t.status === 'open' ? "处理中" : "已关闭" }}</span></span>
          <span>{{ t.messageCount }}</span>
          <span class="muted">{{ formatTime(t.updatedAt) }}</span>
          <span><router-link :to="`/admin/tickets/${t.id}`" class="btn-link">处理</router-link></span>
        </div>
      </div>
      <p class="admin-empty" v-else>没有匹配的工单</p>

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

const tickets = ref([]);
const statusFilter = ref("");
const page = ref(1);
const limit = 20;
const total = ref(0);

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / limit)));

async function load(p = 1) {
  page.value = p;
  try {
    const params = { page: p, limit };
    if (statusFilter.value) params.status = statusFilter.value;
    const data = await api.adminTickets(params);
    tickets.value = data.tickets;
    total.value = data.total;
  } catch (e) {
    console.error(e);
  }
}

onMounted(() => load(1));
</script>