<template>
  <div>
    <h1 class="admin-page-title">用户管理</h1>

    <div class="admin-toolbar">
      <input
        v-model="search"
        type="text"
        class="admin-input"
        placeholder="搜索邮箱…"
        @keyup.enter="load(1)"
      />
      <button class="btn btn-primary btn-sm" @click="load(1)">搜索</button>
    </div>

    <div class="admin-panel">
      <div class="admin-table" v-if="users.length">
        <div class="admin-tr admin-th users-grid">
          <span>ID</span><span>邮箱</span><span>角色</span><span>状态</span><span>订单数</span><span>累计消费</span><span>注册时间</span><span>操作</span>
        </div>
        <div class="admin-tr users-grid" v-for="u in users" :key="u.id">
          <span class="mono">#{{ u.id }}</span>
          <span class="ellipsis">{{ u.email }}</span>
          <span><span class="badge" :class="u.role === 'admin' ? 'role-admin' : 'role-user'">{{ u.role === 'admin' ? '管理员' : '用户' }}</span></span>
          <span><span class="badge" :class="u.status === 'active' ? 'paid' : 'cancelled'">{{ u.status === 'active' ? '正常' : '禁用' }}</span></span>
          <span>{{ u.order_count }}</span>
          <span>{{ formatMoney(u.total_spent) }}</span>
          <span class="muted">{{ formatTime(u.created_at) }}</span>
          <span class="admin-actions">
            <button
              class="btn-link"
              @click="toggleRole(u)"
              :disabled="u.id === currentUserId"
            >
              {{ u.role === 'admin' ? '降为用户' : '设为管理员' }}
            </button>
            <button
              class="btn-link danger"
              @click="toggleStatus(u)"
              :disabled="u.id === currentUserId"
            >
              {{ u.status === 'active' ? '禁用' : '启用' }}
            </button>
          </span>
        </div>
      </div>
      <p class="admin-empty" v-else>没有匹配的用户</p>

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
import { useAuth } from "../../composables/useAuth.js";
import { formatTime, formatMoney } from "../../utils/format.js";

const { user: currentUser } = useAuth();
const currentUserId = computed(() => currentUser.value?.id);

const users = ref([]);
const search = ref("");
const page = ref(1);
const limit = 20;
const total = ref(0);
const message = ref("");
const messageType = ref("info");

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / limit)));

async function load(p = 1) {
  page.value = p;
  try {
    const data = await api.adminUsers({ search: search.value, page: p, limit });
    users.value = data.users;
    total.value = data.total;
  } catch (e) {
    message.value = e.message;
    messageType.value = "error";
  }
}

async function toggleRole(u) {
  const newRole = u.role === "admin" ? "user" : "admin";
  if (!confirm(`确定将 ${u.email} 的角色改为「${newRole === "admin" ? "管理员" : "用户"}」？`)) return;
  await updateUser(u.id, { role: newRole });
}

async function toggleStatus(u) {
  const newStatus = u.status === "active" ? "disabled" : "active";
  const action = newStatus === "disabled" ? "禁用" : "启用";
  if (!confirm(`确定${action} ${u.email} 的账号？`)) return;
  await updateUser(u.id, { status: newStatus });
}

async function updateUser(id, data) {
  message.value = "";
  try {
    await api.adminUpdateUser(id, data);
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