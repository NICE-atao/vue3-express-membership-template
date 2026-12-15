/**
 * 通用格式化工具
 */

const STATUS_MAP = {
  pending: "待支付",
  paid: "已支付",
  cancelled: "已取消",
  refunded: "已退款",
};

export function statusText(status) {
  return STATUS_MAP[status] || status;
}

export function statusClass(status) {
  return status; // pending / paid / cancelled / refunded
}

// SQLite datetime('now') 为 UTC，转为本地可读格式
export function formatTime(t) {
  if (!t) return "—";
  const d = new Date(String(t).replace(" ", "T") + "Z");
  if (isNaN(d.getTime())) return t;
  return d.toLocaleString("zh-CN", { hour12: false });
}

export function formatMoney(n) {
  return "¥" + Number(n || 0).toFixed(2);
}