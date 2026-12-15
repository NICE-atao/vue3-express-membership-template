/**
 * 邀请返佣工具（纯函数，不依赖数据库，可被 db.js / index.js 安全引用）
 *
 * ★ 二次开发提示：
 *   - 返佣比例：环境变量 REFERRAL_RATE（默认 0.1 = 订单实付金额的 10%）
 *   - 想改成"固定奖励"或"阶梯返佣"，修改 calcCommission 即可
 */
import crypto from "node:crypto";

// 去掉易混淆字符（0/O、1/I/L）
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function generateReferralCode(len = 8) {
  const bytes = crypto.randomBytes(len);
  let code = "";
  for (let i = 0; i < len; i++) {
    code += ALPHABET[bytes[i] % ALPHABET.length];
  }
  return code;
}

// 返佣比例（订单实付金额 × 比例，保留两位小数）
export const REFERRAL_RATE = Number(process.env.REFERRAL_RATE || 0.1);

export function calcCommission(paidAmount) {
  return Math.round(paidAmount * REFERRAL_RATE * 100) / 100;
}