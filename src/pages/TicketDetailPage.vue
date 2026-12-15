<template>
  <div class="dashboard-wrap">
    <Navbar />
    <main class="container ticket-detail">
      <div class="tickets-head">
        <div>
          <h1 class="tickets-title" v-if="ticket">{{ ticket.subject }}</h1>
          <p class="tickets-sub" v-else>工单详情</p>
        </div>
        <router-link to="/tickets" class="btn btn-outline btn-sm">← 返回列表</router-link>
      </div>

      <div class="admin-panel ticket-thread" v-if="ticket">
        <div class="ticket-status-row">
          <span class="badge" :class="ticket.status === 'open' ? 'paid' : 'cancelled'">
            {{ ticket.status === 'open' ? '处理中' : '已关闭' }}
          </span>
          <span class="muted">创建于 {{ formatTime(ticket.createdAt) }}</span>
        </div>

        <div class="ticket-messages">
          <div
            class="ticket-msg"
            :class="m.authorRole === 'admin' ? 'from-admin' : 'from-user'"
            v-for="m in messages"
            :key="m.id"
          >
            <div class="ticket-msg-meta">
              <strong>{{ m.authorRole === 'admin' ? '客服' : '我' }}</strong>
              <span class="muted">{{ formatTime(m.createdAt) }}</span>
            </div>
            <div class="ticket-msg-body">{{ m.body }}</div>
          </div>
        </div>

        <!-- 回复框（已关闭则不可回复） -->
        <form class="ticket-reply" @submit.prevent="sendReply" v-if="ticket.status === 'open'">
          <textarea v-model="replyBody" rows="3" maxlength="2000" required placeholder="输入回复内容…"></textarea>
          <div class="admin-modal-actions" style="justify-content: flex-end">
            <button type="submit" class="btn btn-primary" :disabled="sending">
              {{ sending ? "发送中…" : "发送回复" }}
            </button>
          </div>
          <p class="admin-message error" v-if="error">{{ error }}</p>
        </form>
        <p class="admin-message info" v-else>此工单已关闭，无法继续回复。如有新问题请另建工单。</p>
      </div>

      <p class="admin-empty" v-else-if="!loading">工单不存在</p>
      <p class="admin-empty" v-else>加载中…</p>
    </main>
    <Footer />
  </div>
</template>

<script setup>
import { ref, onMounted } from "vue";
import { useRoute } from "vue-router";
import Navbar from "../components/Navbar.vue";
import Footer from "../components/Footer.vue";
import { api } from "../api/client.js";
import { formatTime } from "../utils/format.js";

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
    const data = await api.ticket(route.params.id);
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
    await api.replyTicket(route.params.id, replyBody.value);
    replyBody.value = "";
    await load();
  } catch (e) {
    error.value = e.message;
  } finally {
    sending.value = false;
  }
}

onMounted(load);
</script>