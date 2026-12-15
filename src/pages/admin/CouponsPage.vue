<template>
  <div>
    <div class="admin-page-head">
      <h1 class="admin-page-title">优惠券管理</h1>
      <button class="btn btn-primary btn-sm" @click="openCreate">+ 新增优惠券</button>
    </div>

    <div class="admin-panel">
      <div class="admin-table" v-if="coupons.length">
        <div class="admin-tr admin-th coupons-grid">
          <span>券码</span><span>类型</span><span>面值</span><span>门槛</span><span>使用次数</span><span>有效期</span><span>状态</span><span>操作</span>
        </div>
        <div class="admin-tr coupons-grid" v-for="c in coupons" :key="c.id">
          <span class="mono">{{ c.code }}</span>
          <span>{{ c.kind === "percent" ? "折扣" : "立减" }}</span>
          <span>{{ c.kind === "percent" ? c.value + "%" : "¥" + c.value }}</span>
          <span>{{ c.minAmount > 0 ? "满 ¥" + c.minAmount : "无" }}</span>
          <span>{{ c.usedCount }}{{ c.maxUses > 0 ? " / " + c.maxUses : "" }}</span>
          <span class="muted">{{ c.expiresAt ? c.expiresAt.slice(0, 10) : "永久" }}</span>
          <span><span class="badge" :class="c.active ? 'paid' : 'cancelled'">{{ c.active ? "启用" : "停用" }}</span></span>
          <span class="admin-actions">
            <button class="btn-link" @click="toggleActive(c)">{{ c.active ? "停用" : "启用" }}</button>
          </span>
        </div>
      </div>
      <p class="admin-empty" v-else>暂无优惠券</p>
    </div>

    <p class="admin-message" :class="messageType" v-if="message">{{ message }}</p>

    <!-- 新增弹窗 -->
    <div class="admin-modal-mask" v-if="showModal" @click.self="showModal = false">
      <div class="admin-modal">
        <h2>新增优惠券</h2>
        <form @submit.prevent="save">
          <div class="form-group">
            <label>券码（自动转大写）</label>
            <input v-model="form.code" type="text" required placeholder="如 SUMMER20" maxlength="32" />
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>类型</label>
              <select v-model="form.kind" class="admin-input">
                <option value="fixed">立减（元）</option>
                <option value="percent">折扣（%）</option>
              </select>
            </div>
            <div class="form-group">
              <label>面值</label>
              <input v-model.number="form.value" type="number" step="0.01" required :placeholder="form.kind === 'percent' ? '如 10 表示九折' : '如 5 表示减 5 元'" />
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>最低消费（元，0 = 无门槛）</label>
              <input v-model.number="form.minAmount" type="number" step="0.01" min="0" />
            </div>
            <div class="form-group">
              <label>限用次数（0 = 不限）</label>
              <input v-model.number="form.maxUses" type="number" min="0" />
            </div>
          </div>
          <div class="form-group">
            <label>过期日期（留空 = 永久）</label>
            <input v-model="form.expiresAt" type="date" />
          </div>
          <div class="admin-modal-actions">
            <button type="button" class="btn btn-outline" @click="showModal = false">取消</button>
            <button type="submit" class="btn btn-primary" :disabled="saving">{{ saving ? "保存中…" : "创建" }}</button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from "vue";
import { api } from "../../api/client.js";

const coupons = ref([]);
const showModal = ref(false);
const saving = ref(false);
const message = ref("");
const messageType = ref("info");

const form = ref({
  code: "",
  kind: "fixed",
  value: 5,
  minAmount: 0,
  maxUses: 0,
  expiresAt: "",
});

async function load() {
  try {
    const data = await api.adminCoupons();
    coupons.value = data.coupons;
  } catch (e) {
    message.value = e.message;
    messageType.value = "error";
  }
}

function openCreate() {
  form.value = { code: "", kind: "fixed", value: 5, minAmount: 0, maxUses: 0, expiresAt: "" };
  showModal.value = true;
}

async function save() {
  saving.value = true;
  message.value = "";
  try {
    await api.adminCreateCoupon({
      ...form.value,
      expiresAt: form.value.expiresAt || null,
    });
    showModal.value = false;
    messageType.value = "success";
    message.value = "优惠券已创建";
    await load();
  } catch (e) {
    messageType.value = "error";
    message.value = e.message;
  } finally {
    saving.value = false;
  }
}

async function toggleActive(c) {
  const action = c.active ? "停用" : "启用";
  if (!confirm(`确定${action}优惠券「${c.code}」？`)) return;
  try {
    if (c.active) {
      await api.adminDeleteCoupon(c.id); // 软删除=停用
    } else {
      await api.adminUpdateCoupon(c.id, { active: true });
    }
    messageType.value = "success";
    message.value = `已${action}`;
    await load();
  } catch (e) {
    messageType.value = "error";
    message.value = e.message;
  }
}

onMounted(load);
</script>