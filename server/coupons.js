/**
 * 优惠券逻辑（校验 + 抵扣计算）
 *
 * 规则：
 *   - kind = 'fixed'   ：立减 value 元（不超过订单金额）
 *   - kind = 'percent' ：打折 value%（如 10 = 九折，抵扣不超过订单金额）
 *   - min_amount        ：订单原价需 ≥ min_amount 才可使用
 *   - max_uses          ：0 = 不限使用次数
 *   - expires_at        ：NULL = 永久有效
 */
import { db } from "./db.js";

/**
 * 校验优惠券是否可用于指定金额。
 * @returns {{ ok: true, coupon, discount } | { ok: false, error }}
 */
export function checkCoupon(code, planPrice) {
  const coupon = db
    .prepare("SELECT * FROM coupons WHERE code = ?")
    .get(String(code || "").trim().toUpperCase());

  if (!coupon) return { ok: false, error: "优惠券不存在" };
  if (!coupon.active) return { ok: false, error: "优惠券已停用" };
  if (coupon.expires_at && coupon.expires_at < new Date().toISOString().slice(0, 19).replace("T", " ")) {
    return { ok: false, error: "优惠券已过期" };
  }
  if (coupon.max_uses > 0 && coupon.used_count >= coupon.max_uses) {
    return { ok: false, error: "优惠券次数已用完" };
  }
  if (planPrice < coupon.min_amount) {
    return { ok: false, error: `订单满 ¥${coupon.min_amount} 才可使用此券` };
  }

  let discount;
  if (coupon.kind === "percent") {
    discount = Math.round(planPrice * (coupon.value / 100) * 100) / 100;
  } else {
    discount = coupon.value;
  }
  discount = Math.min(discount, planPrice); // 抵扣不超过订单金额

  return { ok: true, coupon, discount };
}

/** 使用次数 +1（支付成功时调用，按券码匹配） */
export function incrementCouponUse(code) {
  db.prepare("UPDATE coupons SET used_count = used_count + 1 WHERE code = ?").run(code);
}

/**
 * ★ 支付阶段原子性占用券名额（防「创建-支付窗口」滥用）。
 * 条件更新：仅当券仍有效且未满次数时 +1，返回是否成功。
 * 单条 UPDATE 在 SQLite 内原子执行，并发/连续下单都无法超用。
 */
export function consumeCouponUse(code) {
  const result = db
    .prepare(
      `UPDATE coupons SET used_count = used_count + 1
       WHERE code = ? AND active = 1
         AND (max_uses = 0 OR used_count < max_uses)
         AND (expires_at IS NULL OR expires_at > datetime('now'))`
    )
    .run(String(code || "").trim().toUpperCase());
  return result.changes === 1;
}