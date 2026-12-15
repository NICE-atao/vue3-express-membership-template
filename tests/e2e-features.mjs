/**
 * 端到端测试 2：邮箱验证码 + 密码管理 + 安全（限流/掉权）+ 操作日志 + CSV 导出
 * 自包含：所有用户均现场注册。运行前提同 e2e-core。
 * 注意：本文件会触发限流（429），请最后运行或在独立时段运行。
 */
const base = process.env.API_BASE || "http://localhost:3001";
const J = { "Content-Type": "application/json" };
const results = [];
const ok = (name, cond, extra = "") => {
  results.push(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? "  [" + extra + "]" : ""}`);
  if (!cond) process.exitCode = 1;
};

async function registerFresh(prefix) {
  const email = `${prefix}_${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}@test.com`;
  const send = await fetch(base + "/api/auth/send-code", {
    method: "POST", headers: J, body: JSON.stringify({ email }),
  }).then((r) => r.json());
  const reg = await fetch(base + "/api/auth/register", {
    method: "POST", headers: J,
    body: JSON.stringify({ email, password: "password123", code: send.devCode }),
  }).then((r) => r.json());
  return { email, token: reg.token };
}

export async function run() {
  // ===== 验证码流程 =====
  const email = `code_${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}@test.com`;

  const badEmail = await fetch(base + "/api/auth/send-code", {
    method: "POST", headers: J, body: JSON.stringify({ email: "not-an-email" }),
  });
  ok("无效邮箱 400", badEmail.status === 400);

  const send1 = await fetch(base + "/api/auth/send-code", {
    method: "POST", headers: J, body: JSON.stringify({ email }),
  }).then((r) => r.json());
  ok("发送验证码（开发模式）", send1.ok && !!send1.devCode, `code=${send1.devCode}`);

  const send2 = await fetch(base + "/api/auth/send-code", {
    method: "POST", headers: J, body: JSON.stringify({ email }),
  });
  ok("冷却期内重发 429", send2.status === 429);

  const wrongCode = await fetch(base + "/api/auth/register", {
    method: "POST", headers: J,
    body: JSON.stringify({ email, password: "password123", code: "000000" }),
  });
  ok("错误验证码 400", wrongCode.status === 400);

  const reg = await fetch(base + "/api/auth/register", {
    method: "POST", headers: J,
    body: JSON.stringify({ email, password: "password123", code: send1.devCode }),
  }).then((r) => r.json());
  ok("正确验证码注册", !!reg.token);

  const reuse = await fetch(base + "/api/auth/register", {
    method: "POST", headers: J,
    body: JSON.stringify({ email: `reuse_${Date.now()}@test.com`, password: "password123", code: send1.devCode }),
  });
  ok("验证码不可重复使用", reuse.status === 400);

  // ===== 修改密码 =====
  const H = { Authorization: "Bearer " + reg.token, ...J };
  const wrongCur = await fetch(base + "/api/auth/change-password", {
    method: "POST", headers: H,
    body: JSON.stringify({ currentPassword: "wrongpass", newPassword: "newpass123" }),
  });
  ok("当前密码错误 400", wrongCur.status === 400);

  const change = await fetch(base + "/api/auth/change-password", {
    method: "POST", headers: H,
    body: JSON.stringify({ currentPassword: "password123", newPassword: "newpass123" }),
  }).then((r) => r.json());
  ok("修改密码成功", change.ok);

  const relogin = await fetch(base + "/api/auth/login", {
    method: "POST", headers: J,
    body: JSON.stringify({ email, password: "newpass123" }),
  }).then((r) => r.json());
  ok("新密码可登录", !!relogin.token);

  // ===== 忘记密码 / 重置 =====
  const forgot = await fetch(base + "/api/auth/forgot-code", {
    method: "POST", headers: J, body: JSON.stringify({ email }),
  }).then((r) => r.json());
  ok("发送重置验证码", forgot.ok && !!forgot.devCode);

  const reset = await fetch(base + "/api/auth/reset-password", {
    method: "POST", headers: J,
    body: JSON.stringify({ email, code: forgot.devCode, newPassword: "resetpass123" }),
  }).then((r) => r.json());
  ok("重置密码成功", reset.ok);

  const relogin2 = await fetch(base + "/api/auth/login", {
    method: "POST", headers: J,
    body: JSON.stringify({ email, password: "resetpass123" }),
  }).then((r) => r.json());
  ok("重置后新密码可登录", !!relogin2.token);

  // ===== 禁用用户立即掉权 =====
  const adminLogin = await fetch(base + "/api/auth/login", {
    method: "POST", headers: J,
    body: JSON.stringify({ email: process.env.ADMIN_EMAIL || "admin@example.com", password: process.env.ADMIN_PASSWORD || "admin123456" }),
  }).then((r) => r.json());
  const AH = { Authorization: "Bearer " + adminLogin.token, ...J };

  const C = await registerFresh("featC");
  const CHdr = { Authorization: "Bearer " + C.token, ...J };
  const before = await fetch(base + "/api/orders/mine", { headers: CHdr });
  ok("禁用前可访问", before.ok);

  // 找到 C 的用户 id
  const meC = await fetch(base + "/api/auth/me", { headers: CHdr }).then((r) => r.json());
  await fetch(base + `/api/admin/users/${meC.user.id}`, {
    method: "PATCH", headers: AH, body: JSON.stringify({ status: "disabled" }),
  });

  const after = await fetch(base + "/api/orders/mine", { headers: CHdr });
  ok("禁用后立即掉权 403", after.status === 403);

  // ===== 操作日志 =====
  const logsData = await fetch(base + "/api/admin/audit-logs", { headers: AH }).then((r) => r.json());
  ok("日志接口返回", Array.isArray(logsData.logs) && logsData.logs.length > 0, `total=${logsData.total}`);
  ok("含注册日志", logsData.logs.some((l) => l.action === "user.register"));
  ok("含改密日志", logsData.logs.some((l) => l.action === "auth.change_password"));
  ok("含禁用用户日志", logsData.logs.some((l) => l.action === "admin.user.update"));

  const denied = await fetch(base + "/api/admin/audit-logs", { headers: CHdr });
  ok("被禁用用户访问日志 403", denied.status === 403 || denied.status === 401);

  // ===== CSV 导出 =====
  for (const type of ["users", "orders", "commissions", "tickets"]) {
    const res = await fetch(base + `/api/admin/export/${type}`, { headers: AH });
    const buf = Buffer.from(await res.arrayBuffer());
    const hasBom = buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
    ok(`导出 ${type}.csv`, res.ok && res.headers.get("content-type")?.includes("text/csv") && hasBom);
  }

  const badType = await fetch(base + "/api/admin/export/nope", { headers: AH });
  ok("未知导出类型 404", badType.status === 404);

  // ===== 限流（放最后，避免影响其他用例） =====
  let got429 = false;
  for (let i = 0; i < 40; i++) {
    const r = await fetch(base + "/api/auth/login", {
      method: "POST", headers: J,
      body: JSON.stringify({ email: "ratelimit@test.com", password: "x" }),
    });
    if (r.status === 429) { got429 = true; break; }
  }
  ok("登录限流触发 429", got429);
}

import { pathToFileURL } from "node:url";

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run()
    .then(() => {
      console.log(results.join("\n"));
      console.log(process.exitCode ? "\n=== e2e-features 有失败项 ===" : "\n=== e2e-features 全部通过 ===");
    })
    .catch((e) => {
      console.error("e2e-features 异常:", e.message);
      process.exitCode = 1;
    });
}