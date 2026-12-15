<template>
  <div>
    <h1 class="admin-page-title">站点设置</h1>

    <div class="admin-panel admin-panel-form">
      <form @submit.prevent="save">
        <div class="form-group">
          <label>网站名称（中文）</label>
          <input v-model="form.site_name" type="text" placeholder="精靈學院" />
        </div>
        <div class="form-group">
          <label>网站名称（英文）</label>
          <input v-model="form.site_name_en" type="text" placeholder="RioLU.443" />
        </div>
        <div class="form-group">
          <label>客服邮箱</label>
          <input v-model="form.support_email" type="email" placeholder="support@example.com" />
        </div>
        <div class="form-group">
          <label>站点公告（留空则不显示）</label>
          <textarea v-model="form.notice" rows="3" placeholder="如需展示公告，请在此填写"></textarea>
        </div>
        <div class="admin-modal-actions" style="justify-content: flex-start">
          <button type="submit" class="btn btn-primary" :disabled="saving">{{ saving ? "保存中…" : "保存设置" }}</button>
        </div>
      </form>

      <p class="admin-message" :class="messageType" v-if="message">{{ message }}</p>
    </div>

    <p class="admin-hint">
      提示：此处的设置已实时接入官网——「网站名称」显示在导航栏品牌区，「站点公告」非空时会以横幅形式展示在官网首页顶部。
    </p>
  </div>
</template>

<script setup>
import { ref, onMounted } from "vue";
import { api } from "../../api/client.js";

const form = ref({
  site_name: "",
  site_name_en: "",
  support_email: "",
  notice: "",
});
const saving = ref(false);
const message = ref("");
const messageType = ref("info");

async function load() {
  try {
    const data = await api.adminSettings();
    form.value = { ...form.value, ...data.settings };
  } catch (e) {
    message.value = e.message;
    messageType.value = "error";
  }
}

async function save() {
  saving.value = true;
  message.value = "";
  try {
    await api.adminUpdateSettings(form.value);
    messageType.value = "success";
    message.value = "设置已保存";
  } catch (e) {
    messageType.value = "error";
    message.value = e.message;
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>