<template>
  <div>
    <h1 class="admin-page-title">官网内容</h1>
    <p class="admin-hint admin-hint-top">
      此页面编辑的内容会实时展示在官网首页（Hero 区、FAQ 区）。保存后刷新官网即可看到效果。
    </p>

    <div class="admin-panel admin-panel-form content-form" v-if="!loading">
      <!-- Hero 区文案 -->
      <section class="content-section">
        <h2>首屏（Hero）文案</h2>
        <div class="form-group">
          <label>顶部小标签（eyebrow）</label>
          <input v-model="form.hero.eyebrow" type="text" maxlength="40" />
        </div>
        <div class="form-group">
          <label>主标题（第一行）</label>
          <input v-model="form.hero.titleTop" type="text" maxlength="60" />
        </div>
        <div class="form-group">
          <label>主标题（第二行 · 渐变色）</label>
          <input v-model="form.hero.titleGradient" type="text" maxlength="60" />
        </div>
        <div class="form-group">
          <label>副标题描述</label>
          <textarea v-model="form.hero.subtitle" rows="3" maxlength="500"></textarea>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>主按钮文字</label>
            <input v-model="form.hero.ctaPrimaryText" type="text" maxlength="20" />
          </div>
          <div class="form-group">
            <label>次按钮文字</label>
            <input v-model="form.hero.ctaSecondaryText" type="text" maxlength="20" />
          </div>
        </div>
      </section>

      <!-- FAQ 区 -->
      <section class="content-section">
        <h2>常见问题（FAQ）</h2>
        <div class="form-row">
          <div class="form-group">
            <label>区段小标签</label>
            <input v-model="form.faqSection.tag" type="text" maxlength="40" />
          </div>
          <div class="form-group">
            <label>区段标题</label>
            <input v-model="form.faqSection.title" type="text" maxlength="60" />
          </div>
        </div>

        <div
          class="faq-edit-item"
          v-for="(faq, i) in form.faqs"
          :key="i"
        >
          <div class="faq-edit-head">
            <span class="faq-edit-index">Q{{ i + 1 }}</span>
            <div class="admin-actions">
              <button class="btn-link" :disabled="i === 0" @click="moveFaq(i, -1)">上移</button>
              <button class="btn-link" :disabled="i === form.faqs.length - 1" @click="moveFaq(i, 1)">下移</button>
              <button class="btn-link danger" @click="removeFaq(i)">删除</button>
            </div>
          </div>
          <div class="form-group">
            <input v-model="faq.q" type="text" maxlength="120" placeholder="问题（必填）" />
          </div>
          <div class="form-group">
            <textarea v-model="faq.a" rows="2" maxlength="1000" placeholder="答案"></textarea>
          </div>
        </div>

        <button class="btn btn-outline btn-sm" @click="addFaq">+ 添加问题</button>
      </section>

      <div class="admin-modal-actions">
        <button class="btn btn-primary" :disabled="saving" @click="save">
          {{ saving ? "保存中…" : "保存并发布" }}
        </button>
      </div>

      <p class="admin-message" :class="messageType" v-if="message">{{ message }}</p>
    </div>

    <p class="admin-empty" v-else>加载中…</p>
  </div>
</template>

<script setup>
import { ref, onMounted } from "vue";
import { api } from "../../api/client.js";

const loading = ref(true);
const saving = ref(false);
const message = ref("");
const messageType = ref("info");

const form = ref({
  hero: {
    eyebrow: "",
    titleTop: "",
    titleGradient: "",
    subtitle: "",
    ctaPrimaryText: "",
    ctaSecondaryText: "",
  },
  faqSection: { tag: "", title: "" },
  faqs: [],
});

async function load() {
  loading.value = true;
  try {
    const data = await api.adminHomeContent();
    const c = data.content;
    form.value = {
      hero: { ...c.hero },
      faqSection: { ...c.faqSection },
      faqs: c.faqs.map((f) => ({ q: f.q, a: f.a })),
    };
  } catch (e) {
    messageType.value = "error";
    message.value = e.message;
  } finally {
    loading.value = false;
  }
}

function addFaq() {
  form.value.faqs.push({ q: "", a: "" });
}

function removeFaq(i) {
  if (!confirm(`确定删除问题「${form.value.faqs[i].q || "（未填写）"}」？`)) return;
  form.value.faqs.splice(i, 1);
}

function moveFaq(i, dir) {
  const j = i + dir;
  if (j < 0 || j >= form.value.faqs.length) return;
  const arr = form.value.faqs;
  [arr[i], arr[j]] = [arr[j], arr[i]];
}

async function save() {
  // 前端基础校验：问题不能为空
  const empty = form.value.faqs.findIndex((f) => !f.q.trim());
  if (empty !== -1) {
    messageType.value = "error";
    message.value = `第 ${empty + 1} 个问题的内容为空，请填写或删除`;
    return;
  }

  saving.value = true;
  message.value = "";
  try {
    await api.adminUpdateHomeContent(form.value);
    messageType.value = "success";
    message.value = "已保存，官网首页将展示新内容";
  } catch (e) {
    messageType.value = "error";
    message.value = e.message;
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>