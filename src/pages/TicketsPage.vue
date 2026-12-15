<template>
  <div class="dashboard-wrap">
    <Navbar />
    <main class="container tickets-page">
      <div class="tickets-head">
        <div>
          <h1 class="tickets-title">我的工单</h1>
          <p class="tickets-sub">遇到问题？提交工单，客服会尽快回复你。</p>
        </div>
        <router-link to="/dashboard" class="btn btn-outline btn-sm">← 返回会员中心</router-link>
      </div>

      <!-- 新建工单 -->
      <div class="admin-panel ticket-create" v-if="!creating">
        <button class="btn btn-primary" @click="creating = true">+ 新建工单</button>
      </div>

      <div class="admin-panel ticket-create" v-else>
        <form @submit.prevent="submitTicket">
          <div class="form-group">
            <label>标题</label>
            <input v-model="newSubject" type="text" maxlength="100" required placeholder="简要描述你的问题" />
          </div>
          <div class="form-group">
            <label>问题描述</label>
            <textarea v-model="newBody" rows="5" maxlength="2000" required placeholder="详细描述遇到的问题，便于客服快速定位…"></textarea>
          </div>
          <div class="admin-modal-actions" style="justify-content: flex-start">
            <button type="button" class="btn btn-outline" @click="creating = false">取消</button>
            <button type="submit" class="btn btn-primary" :disabled="submitting">
              {{ submitting ? "提交中…" : "提交工单" }}
            </button>
          </div>
          <p class="admin-message error" v-if="error">{{ error }}</p>
        </form>
      </div>

      <!-- 工单列表 -->
      <div class="admin-panel" v-if="tickets.length">
        <div class="admin-table">
          <div class="admin-tr admin-th tickets-grid">
            <span>#</span><span>标题</span><span>状态</span><span>消息数</span><span>最近更新</span><span></span>
          </div>
          <div class="admin-tr tickets-grid" v-for="t in tickets" :key="t.id">
            <span class="mono">{{ t.id }}</span>
            <span class="ellipsis">{{ t.subject }}</span>
            <span><span class="badge" :class="t.status === 'open' ? 'paid' : 'cancelled'">{{ t.status === 'open' ? '处理中' : '已关闭' }}</span></span>
            <span>{{ t.messageCount }}</span>
            <span class="muted">{{ formatTime(t.updatedAt || t.createdAt) }}</span>
            <span><router-link :to="`/tickets/${t.id}`" class="btn-link">查看</router-link></span>
          </div>
        </div>
      </div>
      <p class="admin-empty" v-else-if="!creating">还没有工单，点击上方按钮新建一个</p>
    </main>
    <Footer />
  </div>
</template>

<script setup>
import { ref, onMounted } from "vue";
import { useRouter } from "vue-router";
import Navbar from "../components/Navbar.vue";
import Footer from "../components/Footer.vue";
import { api } from "../api/client.js";
import { formatTime } from "../utils/format.js";

const router = useRouter();
const tickets = ref([]);
const creating = ref(false);
const submitting = ref(false);
const newSubject = ref("");
const newBody = ref("");
const error = ref("");

async function load() {
  try {
    const data = await api.tickets();
    tickets.value = data.tickets;
  } catch (e) {
    error.value = e.message;
  }
}

async function submitTicket() {
  submitting.value = true;
  error.value = "";
  try {
    const data = await api.createTicket(newSubject.value, newBody.value);
    router.push(`/tickets/${data.id}`);
  } catch (e) {
    error.value = e.message;
  } finally {
    submitting.value = false;
  }
}

onMounted(load);
</script>