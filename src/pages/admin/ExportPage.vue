<template>
  <div>
    <h1 class="admin-page-title">数据导出</h1>
    <p class="admin-hint admin-hint-top">
      将业务数据导出为 CSV 文件（UTF-8 带 BOM，可直接用 Excel 打开）。导出操作本身也会记录到操作日志。
    </p>

    <div class="export-grid">
      <div class="export-card" v-for="item in exportItems" :key="item.type">
        <h3>{{ item.label }}</h3>
        <p>{{ item.desc }}</p>
        <button class="btn btn-outline btn-sm" :disabled="downloading === item.type" @click="download(item.type)">
          {{ downloading === item.type ? "导出中…" : "下载 CSV" }}
        </button>
      </div>
    </div>

    <p class="admin-message" :class="messageType" v-if="message">{{ message }}</p>
  </div>
</template>

<script setup>
import { ref } from "vue";
import { downloadCsv } from "../../api/client.js";

const exportItems = [
  { type: "users", label: "用户列表", desc: "邮箱、角色、状态、邀请码、订单数、累计消费" },
  { type: "orders", label: "订单列表", desc: "订单号、用户、套餐、金额、优惠、状态、时间" },
  { type: "commissions", label: "返佣记录", desc: "邀请人、被邀请人、佣金金额、关联订单" },
  { type: "tickets", label: "工单列表", desc: "用户、标题、状态、消息数、时间" },
];

const downloading = ref("");
const message = ref("");
const messageType = ref("info");

async function download(type) {
  downloading.value = type;
  message.value = "";
  try {
    await downloadCsv(type);
    messageType.value = "success";
    message.value = "导出成功，浏览器已开始下载";
  } catch (e) {
    messageType.value = "error";
    message.value = e.message;
  } finally {
    downloading.value = "";
  }
}
</script>