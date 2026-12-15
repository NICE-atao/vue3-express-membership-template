<template>
  <div>
    <h1 class="admin-page-title">操作日志</h1>
    <p class="admin-hint admin-hint-top">
      记录注册/登录、下单支付、后台管理等关键操作，便于审计追溯。日志只增不删。
    </p>

    <div class="admin-toolbar">
      <select v-model="actionFilter" class="admin-input" @change="load(1)">
        <option value="">全部动作</option>
        <option v-for="a in actions" :key="a" :value="a">{{ a }}</option>
      </select>
      <input
        v-model="search"
        type="text"
        class="admin-input"
        placeholder="搜索邮箱 / 对象…"
        @keyup.enter="load(1)"
      />
      <button class="btn btn-primary btn-sm" @click="load(1)">搜索</button>
      <button class="btn btn-outline btn-sm" @click="load(1)">刷新</button>
    </div>

    <div class="admin-panel">
      <div class="admin-table" v-if="logs.length">
        <div class="admin-tr admin-th logs-grid">
          <span>#</span><span>时间</span><span>操作者</span><span>动作</span><span>对象</span><span>详情</span><span>IP</span>
        </div>
        <div class="admin-tr logs-grid" v-for="log in logs" :key="log.id">
          <span class="mono">{{ log.id }}</span>
          <span class="muted">{{ formatTime(log.created_at) }}</span>
          <span class="ellipsis">{{ log.actor_email || "—" }}</span>
          <span><code class="log-action">{{ log.action }}</code></span>
          <span class="ellipsis">{{ log.target || "—" }}</span>
          <span class="ellipsis muted" :title="log.detail || ''">{{ detailText(log.detail) }}</span>
          <span class="muted ellipsis">{{ log.ip || "—" }}</span>
        </div>
      </div>
      <p class="admin-empty" v-else>暂无日志</p>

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

const logs = ref([]);
const actions = ref([]);
const actionFilter = ref("");
const search = ref("");
const page = ref(1);
const limit = 30;
const total = ref(0);

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / limit)));

function detailText(detail) {
  if (!detail) return "—";
  try {
    const obj = JSON.parse(detail);
    return Object.entries(obj)
      .filter(([, v]) => v !== null && v !== undefined && v !== "")
      .map(([k, v]) => `${k}: ${v}`)
      .join(" · ");
  } catch {
    return detail;
  }
}

async function load(p = 1) {
  page.value = p;
  try {
    const params = { page: p, limit };
    if (actionFilter.value) params.action = actionFilter.value;
    if (search.value.trim()) params.search = search.value.trim();
    const data = await api.adminAuditLogs(params);
    logs.value = data.logs;
    actions.value = data.actions;
    total.value = data.total;
  } catch (e) {
    console.error(e);
  }
}

onMounted(() => load(1));
</script>