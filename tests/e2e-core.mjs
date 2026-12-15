/**
 * 端到端测试 1：优惠券 + 邀请返佣 + 工单
 * 自包含：所有用户均现场注册，不依赖任何预置用户数据。
 * 运行前提：后端已在 http://localhost:3001 启动（npm run dev，在 server/ 目录）。
 */
const base = process.env.API_BASE || "http://localhost:3001";
const J = { "Content-Type": "application/json" };
const results = [];
const ok = (name, cond, extra = "") => {
  results.push(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? "  [" + extra + "]" : ""}`);
  if (!cond) process.exitCode = 1;
};

// 注册一个全新用户（含验证码流程），返回 token
// 注：邮箱统一小写生成——服务端注册时会做小写规范化（防大小写变体刷号）
async function registerFresh(prefix, ref) {
  const email = `${prefix}_${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}@test.com`.toLowerCase();
  const send = await fetch(base + "/api/auth/send-code", {
    method: "POST", headers: J, body: JSON.stringify({ email }),
  }).then((r) => r.json());
  const reg = await fetch(base + "/api/auth/register", {
    method: "POST", headers: J,
    body: JSON.stringify({ email, password: "password123", code: send.devCode, ref }),
  }).then((r) => r.json());
  return { email, token: reg.token };
}

export async function run() {
  // 0. 管理员登录（种子账号）
  const adminLogin = await fetch(base + "/api/auth/login", {
    method: "POST", headers: J,
    body: JSON.stringify({ email: process.env.ADMIN_EMAIL || "admin@example.com", password: process.env.ADMIN_PASSWORD || "admin123456" }),
  }).then((r) => r.json());
  const AH = { Authorization: "Bearer " + adminLogin.token, ...J };
  ok("管理员登录", !!adminLogin.token);

  // 1. 用户 A 注册（拿到邀请码）
  const A = await registerFresh("coreA");
  const AHdr = { Authorization: "Bearer " + A.token, ...J };
  const meA = await fetch(base + "/api/auth/me", { headers: AHdr }).then((r) => r.json());
  ok("新用户有邀请码", !!meA.user.referralCode, meA.user.referralCode);

  // 2. 用户 B 带 A 的邀请码注册
  const B = await registerFresh("coreB", meA.user.referralCode);
  const BHdr = { Authorization: "Bearer " + B.token, ...J };

  // 3. A 的邀请人数 +1
  const ref0 = await fetch(base + "/api/referrals/mine", { headers: AHdr }).then((r) => r.json());
  ok("邀请人数 +1", ref0.invitedCount >= 1, `count=${ref0.invitedCount}`);

  // 4. 优惠券试算（小写券码，九折）
  const plans = await fetch(base + "/api/plans").then((r) => r.json());
  const plan = plans.plans.find((p) => p.featured) || plans.plans[0];
  const check = await fetch(base + "/api/coupons/check", {
    method: "POST", headers: BHdr,
    body: JSON.stringify({ code: "welcome10", planId: plan.id }),
  }).then((r) => r.json());
  const expectDiscount = Math.round(plan.price * 0.1 * 100) / 100;
  ok("优惠券试算（小写券码）", check.ok && check.discount === expectDiscount, `discount=${check.discount}`);

  // 5. 无效券应报错
  const badCheck = await fetch(base + "/api/coupons/check", {
    method: "POST", headers: BHdr,
    body: JSON.stringify({ code: "NOSUCHCODE", planId: plan.id }),
  });
  ok("无效券返回 400", badCheck.status === 400);

  // 6. 用券下单 + 支付
  const order = await fetch(base + "/api/orders", {
    method: "POST", headers: BHdr,
    body: JSON.stringify({ planId: plan.id, couponCode: "WELCOME10" }),
  }).then((r) => r.json());
  ok("用券下单", order.order?.discount === expectDiscount, `amount=${order.order?.amount}`);
  const payRes = await fetch(base + `/api/orders/${order.order.id}/pay`, { method: "POST", headers: BHdr });
  ok("支付成功", payRes.ok);

  // 6.5 订阅到期时间已写入
  const mine = await fetch(base + "/api/orders/mine", { headers: BHdr }).then((r) => r.json());
  const paidOrder = mine.orders.find((o) => o.id === order.order.id);
  ok("支付后写入到期时间", !!paidOrder?.expiresAt, `expiresAt=${paidOrder?.expiresAt}`);

  // 7. 支付后：A 收到佣金（实付 × 10%）
  const expectCommission = Math.round(order.order.amount * 0.1 * 100) / 100;
  const ref1 = await fetch(base + "/api/referrals/mine", { headers: AHdr }).then((r) => r.json());
  const comm = ref1.commissions.find((c) => c.refereeEmail === B.email);
  ok("返佣到账", !!comm && comm.amount === expectCommission, `commission=${comm?.amount}`);

  // 8. 优惠券使用次数 +1
  const coupons = await fetch(base + "/api/admin/coupons", { headers: AH }).then((r) => r.json());
  const w = coupons.coupons.find((c) => c.code === "WELCOME10");
  ok("券使用次数+1", w && w.usedCount >= 1, `used=${w?.usedCount}`);

  // 9. 管理端返佣列表
  const adminComm = await fetch(base + "/api/admin/commissions", { headers: AH }).then((r) => r.json());
  ok("管理端返佣列表", adminComm.total >= 1, `total=${adminComm.total}`);

  // 10. 工单全流程
  const tk = await fetch(base + "/api/tickets", {
    method: "POST", headers: BHdr,
    body: JSON.stringify({ subject: "E2E 测试工单", body: "这是一条端到端测试消息" }),
  }).then((r) => r.json());
  ok("创建工单", !!tk.id);

  await fetch(base + `/api/admin/tickets/${tk.id}/reply`, {
    method: "POST", headers: AH,
    body: JSON.stringify({ body: "您好，已收到您的问题，正在处理。" }),
  });
  const tkDetail = await fetch(base + `/api/tickets/${tk.id}`, { headers: BHdr }).then((r) => r.json());
  ok("用户看到客服回复", tkDetail.messages?.some((m) => m.authorRole === "admin"));

  await fetch(base + `/api/admin/tickets/${tk.id}`, {
    method: "PATCH", headers: AH,
    body: JSON.stringify({ status: "closed" }),
  });
  const replyAfterClose = await fetch(base + `/api/tickets/${tk.id}/reply`, {
    method: "POST", headers: BHdr,
    body: JSON.stringify({ body: "还能回复吗？" }),
  });
  ok("关闭后用户不可回复", replyAfterClose.status === 400);

  // 11. 管理员优惠券 CRUD
  const code = `E2E${Date.now().toString(36).toUpperCase().slice(-6)}`;
  const created = await fetch(base + "/api/admin/coupons", {
    method: "POST", headers: AH,
    body: JSON.stringify({ code, kind: "fixed", value: 5, minAmount: 20 }),
  });
  ok("创建优惠券", created.status === 201);
  const dup = await fetch(base + "/api/admin/coupons", {
    method: "POST", headers: AH,
    body: JSON.stringify({ code, kind: "fixed", value: 5 }),
  });
  ok("重复券码 409", dup.status === 409);
  const badPct = await fetch(base + "/api/admin/coupons", {
    method: "POST", headers: AH,
    body: JSON.stringify({ code: "TOOMUCH" + Date.now().toString(36).toUpperCase(), kind: "percent", value: 150 }),
  });
  ok("折扣>100 拒绝", badPct.status === 400);
}

import { pathToFileURL } from "node:url";

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run()
    .then(() => {
      console.log(results.join("\n"));
      console.log(process.exitCode ? "\n=== e2e-core 有失败项 ===" : "\n=== e2e-core 全部通过 ===");
    })
    .catch((e) => {
      console.error("e2e-core 异常:", e.message);
      process.exitCode = 1;
    });
}