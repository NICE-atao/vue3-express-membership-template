<template>
  <div>
    <div class="admin-page-head">
      <h1 class="admin-page-title">套餐管理</h1>
      <button class="btn btn-primary btn-sm" @click="openCreate">+ 新增套餐</button>
    </div>

    <div class="admin-panel">
      <div class="admin-table" v-if="plans.length">
        <div class="admin-tr admin-th plans-grid">
          <span>ID</span><span>名称</span><span>价格</span><span>时长</span><span>推荐</span><span>状态</span><span>操作</span>
        </div>
        <div class="admin-tr plans-grid" v-for="p in plans" :key="p.id">
          <span class="mono">#{{ p.id }}</span>
          <span>{{ p.name }}</span>
          <span>{{ formatMoney(p.price) }}{{ p.period }}</span>
          <span>{{ p.durationDays }} 天</span>
          <span>{{ p.featured ? "⭐ " + (p.badge || "推荐") : "—" }}</span>
          <span><span class="badge" :class="p.active ? 'paid' : 'cancelled'">{{ p.active ? '上架中' : '已下架' }}</span></span>
          <span class="admin-actions">
            <button class="btn-link" @click="openEdit(p)">编辑</button>
            <button class="btn-link" v-if="p.active" @click="deactivate(p)">下架</button>
          </span>
        </div>
      </div>
      <p class="admin-empty" v-else>暂无套餐</p>
    </div>

    <p class="admin-message" :class="messageType" v-if="message">{{ message }}</p>

    <!-- 新增/编辑弹窗 -->
    <div class="admin-modal-mask" v-if="showModal" @click.self="showModal = false">
      <div class="admin-modal">
        <h2>{{ editingId ? "编辑套餐" : "新增套餐" }}</h2>
        <form @submit.prevent="save">
          <div class="form-group">
            <label>套餐名称</label>
            <input v-model="form.name" type="text" required placeholder="如：月度会员" />
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>价格（元）</label>
              <input v-model.number="form.price" type="number" step="0.01" required placeholder="29.90" />
            </div>
            <div class="form-group">
              <label>计费周期（展示文案）</label>
              <input v-model="form.period" type="text" placeholder="/ 每月" />
            </div>
          </div>
          <div class="form-group">
            <label>订阅时长（天）— 支付成功后按此计算到期时间</label>
            <input v-model.number="form.durationDays" type="number" min="1" required placeholder="30" />
          </div>
          <div class="form-group">
            <label>简介</label>
            <input v-model="form.desc" type="text" placeholder="一句话描述" />
          </div>
          <div class="form-group">
            <label>权益（每行一条）</label>
            <textarea v-model="featuresText" rows="5" placeholder="100GB 流量&#10;5 台设备"></textarea>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>推荐徽章（留空不显示）</label>
              <input v-model="form.badge" type="text" placeholder="最受欢迎" />
            </div>
            <div class="form-group form-check">
              <label><input type="checkbox" v-model="form.featured" /> 设为推荐套餐</label>
            </div>
          </div>
          <div class="admin-modal-actions">
            <button type="button" class="btn btn-outline" @click="showModal = false">取消</button>
            <button type="submit" class="btn btn-primary" :disabled="saving">{{ saving ? "保存中…" : "保存" }}</button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from "vue";
import { api } from "../../api/client.js";
import { formatMoney } from "../../utils/format.js";

const plans = ref([]);
const showModal = ref(false);
const editingId = ref(null);
const saving = ref(false);
const message = ref("");
const messageType = ref("info");
const featuresText = ref("");

const form = ref({
  name: "",
  price: 0,
  period: "/ 每月",
  durationDays: 30,
  desc: "",
  badge: "",
  featured: false,
});

async function load() {
  try {
    const data = await api.adminPlans();
    plans.value = data.plans;
  } catch (e) {
    message.value = e.message;
    messageType.value = "error";
  }
}

function openCreate() {
  editingId.value = null;
  form.value = { name: "", price: 0, period: "/ 每月", durationDays: 30, desc: "", badge: "", featured: false };
  featuresText.value = "";
  showModal.value = true;
}

function openEdit(p) {
  editingId.value = p.id;
  form.value = {
    name: p.name,
    price: p.price,
    period: p.period,
    durationDays: p.durationDays ?? 30,
    desc: p.desc,
    badge: p.badge,
    featured: p.featured,
  };
  featuresText.value = (p.features || []).join("\n");
  showModal.value = true;
}

async function save() {
  saving.value = true;
  message.value = "";
  const payload = {
    ...form.value,
    features: featuresText.value.split("\n").map((s) => s.trim()).filter(Boolean),
  };
  try {
    if (editingId.value) {
      await api.adminUpdatePlan(editingId.value, payload);
    } else {
      await api.adminCreatePlan(payload);
    }
    showModal.value = false;
    messageType.value = "success";
    message.value = "保存成功";
    await load();
  } catch (e) {
    messageType.value = "error";
    message.value = e.message;
  } finally {
    saving.value = false;
  }
}

async function deactivate(p) {
  if (!confirm(`确定下架套餐「${p.name}」？（历史订单不受影响）`)) return;
  try {
    await api.adminDeletePlan(p.id);
    messageType.value = "success";
    message.value = "已下架";
    await load();
  } catch (e) {
    messageType.value = "error";
    message.value = e.message;
  }
}

onMounted(load);
</script>