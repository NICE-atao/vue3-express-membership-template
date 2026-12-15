<template>
  <div>
    <div class="admin-page-head">
      <h1 class="admin-page-title" v-if="ticket">工单 #{{ ticket.id }}</h1>
      <h1 class="admin-page-title" v-else>工单详情</h1>
      <router-link to="/admin/tickets" class="btn btn-outline btn-sm">← 返回列表</router-link>
    </div>

    <div class="admin-panel admin-panel-form" v-if="ticket">
      <div class="ticket-admin-meta">
        <div>
          <strong>{{ ticket.subject }}</strong>
          <p class="muted">用户：{{ ticket.userEmail }} · 创建于 {{ formatTime(ticket.createdAt) }}</p>
        </div>
        <div class="ticket-admin-status">
          <span class="badge" :class="ticket.status === 'open' ? 'paid' : 'cancelled'">
            {{ ticket.status === "open" ? "处理中" : "已关闭" }}
          </span>
          <button
            class="btn btn-sm"
            :class="ticket.status === 'open' ? 'btn-outline' : 'btn-primary'"
            @click="toggleStatus"
          >
            {{ ticket.status === "open" ? "关闭工单" : "重新打开" }}
          </button>
        </div>
      </div>

      <div class="ticket-messages admin-ticket-messages">
        <div
          class="ticket-msg"
          :class="m.authorRole === 'admin' ? 'from-admin' : 'from-user'"
          v-for="m in messages"
          :key="m.id"
        >
          <div class="ticket-msg-meta">
            <strong>{{ m.authorRole === "admin" ? "客服（我）" : m.authorEmail }}</strong>
            <span class="muted">{{ formatTime(m.createdAt) }}</span>
          </div>
          <div class="ticket-msg-body">{{ m.body }}</div>
        </div>
      </div>

      <form class="ticket-reply" @submit.prevent="sendReply" v-if="ticket.status === 'open'">
        <textarea v-model="replyBody" rows="4" maxlength="4000" required placeholder="输入回复内容…"></textarea>
        <div class="admin-modal-actions" style="justify-content: flex-end">
          <button type="submit" class="btn btn-primary" :disabled="sending">
            {{ sending ? "发送中…" : "回复用户" }}
          </button>
        </div>
        <p class="admin-message error" v-if="error">{{ error }}</p>
      </form>
      <p class="admin-message info" v-else>工单已关闭。如需继续处理，请点击上方「重新打开」。</p>
    </div>

    <p class="admin-empty" v-else-if="!loading">工单不存在</p>
  </div>
</template>

<script setup>
import { ref, onMounted } from "vue";
import { useRoute } from "vue-router";
import { api } from "../../api/client.js";
import { formatTime } from "../../utils/format.js";

const route = useRoute();
const ticket = ref(null);
const messages = ref([]);
const loading = ref(true);
const replyBody = ref("");
const sending = ref(false);
const error = ref("");

async function load() {
  loading.value = true;
  try {
    const data = await api.adminTicket(route.params.id);
    ticket.value = data.ticket;
    messages.value = data.messages;
  } catch (e) {
    error.value = e.message;
  } finally {
    loading.value = false;
  }
}

async function sendReply() {
  sending.value = true;
  error.value = "";
  try {
    await api.adminReplyTicket(route.params.id, replyBody.value);
    replyBody.value = "";
    await load();
  } catch (e) {
    error.value = e.message;
  } finally {
    sending.value = false;
  }
}

async function toggleStatus() {
  const newStatus = ticket.value.status === "open" ? "closed" : "open";
  const action = newStatus === "closed" ? "关闭" : "重新打开";
  if (!confirm(`确定${action}工单 #${ticket.value.id}？`)) return;
  try {
    await api.adminUpdateTicket(route.params.id, newStatus);
    await load();
  } catch (e) {
    error.value = e.message;
  }
}

onMounted(load);
</script>