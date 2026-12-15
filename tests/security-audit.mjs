/**
 * 深层安全审计：主动攻击模拟套件（DAST 风格）
 * 以攻击者视角对运行中的服务发起真实攻击，验证防御是否生效。
 * 运行前提：后端已在 http://localhost:3001 启动。
 * 用法：node tests/security-audit.mjs（建议重启后端后运行，保证限流桶干净）
 */
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const base = process.env.API_BASE || "http://localhost:3001";
const J = { "Content-Type": "application/json" };
const results = [];
const ok = (name, cond, extra = "") => {
  results.push(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? "  [" + extra + "]" : ""}`);
  if (!cond) process.exitCode = 1;
};
const info = (name, msg) => results.push(`INFO  ${name}  [${msg}]`);

const uid = () => Date.now().toString(36) + Math.floor(Math.random() * 1e4);

async function registerFresh(prefix) {
  const email = `${prefix}_${uid()}@test.com`;
  const send = await fetch(base + "/api/auth/send-code", {
    method: "POST", headers: J, body: JSON.stringify({ email }),
  }).then((r) => r.json());
  if (!send.devCode) throw new Error(`发送验证码失败（可能限流桶已满）：${send.error || "未知"}`);
  const reg = await fetch(base + "/api/auth/register", {
    method: "POST", headers: J,
    body: JSON.stringify({ email, password: "password123", code: send.devCode }),
  }).then((r) => r.json());
  if (!reg.token) throw new Error(`注册失败（可能限流桶已满）：${reg.error || "未知"}`);
  return { email, token: reg.token };
}

// 手工构造 HS256 JWT（用于伪造/篡改攻击）
function forgeJwt(payload, secret, alg = "HS256") {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const header = alg === "none" ? { alg: "none", typ: "JWT" } : { alg, typ: "JWT" };
  const head = b64(header) + "." + b64(payload);
  if (alg === "none") return head + ".";
  const sig = crypto.createHmac("sha256", secret).update(head).digest("base64url");
  return head + "." + sig;
}

async function run() {
  console.log("========== 深层安全审计开始 ==========\n");

  // ===== A. 基线响应头 =====
  const hRes = await fetch(base + "/api/health");
  const h = hRes.headers;
  ok("A1 隐藏 x-powered-by", !h.get("x-powered-by"));
  ok("A2 nosniff 头", h.get("x-content-type-options") === "nosniff");
  ok("A3 X-Frame-Options", !!h.get("x-frame-options"));
  ok("A4 /api 未知路径返回 JSON 404", (await fetch(base + "/api/nope")).status === 404);

  // ===== B. JWT 攻击 =====
  const adminLogin = await fetch(base + "/api/auth/login", {
    method: "POST", headers: J,
    body: JSON.stringify({ email: "admin@example.com", password: "admin123456" }),
  }).then((r) => r.json());
  const AH = { Authorization: "Bearer " + adminLogin.token, ...J };
  ok("B0 管理员登录（基准）", !!adminLogin.token);

  // B1 alg=none 攻击
  const noneTok = forgeJwt({ id: 1, email: "admin@example.com", role: "admin", ver: 0 }, "", "none");
  const noneRes = await fetch(base + "/api/admin/stats", { headers: { Authorization: "Bearer " + noneTok } });
  ok("B1 alg=none 伪造被拒", noneRes.status === 401);

  // B2 错误密钥签名
  const wrongTok = forgeJwt({ id: 1, email: "admin@example.com", role: "admin", ver: 0 }, "wrong-secret-123");
  const wrongRes = await fetch(base + "/api/admin/stats", { headers: { Authorization: "Bearer " + wrongTok } });
  ok("B2 错误密钥签名被拒", wrongRes.status === 401);

  // B3 篡改 payload 提权（用户 token 改 role=admin）
  const U = await registerFresh("secU");
  const UHdr = { Authorization: "Bearer " + U.token, ...J };
  const [h64, p64, s64] = U.token.split(".");
  const payload = JSON.parse(Buffer.from(p64, "base64url").toString());
  payload.role = "admin";
  const tampered = h64 + "." + Buffer.from(JSON.stringify(payload)).toString("base64url") + "." + s64;
  const tamperRes = await fetch(base + "/api/admin/stats", { headers: { Authorization: "Bearer " + tampered } });
  ok("B3 篡改 role 提权被拒", tamperRes.status === 401);

  // B4 模板默认密钥伪造（源码公开 → 默认密钥人尽皆知；验证生产强制机制兜底）
  // 注：即使签名有效，还需命中真实管理员 id 且 token 版本匹配——数据库角色二次校验是第二道防线
  const myId = await fetch(base + "/api/auth/me", { headers: AH }).then((r) => r.json());
  const adminVer = JSON.parse(Buffer.from(adminLogin.token.split(".")[1], "base64url").toString()).ver ?? 0;
  const devTok = forgeJwt({ id: myId.user.id, email: "admin@example.com", role: "admin", ver: adminVer }, "jingling-dev-secret-change-me");
  const devRes = await fetch(base + "/api/admin/stats", { headers: { Authorization: "Bearer " + devTok } });
  info("B4 默认密钥伪造（开发模式）", `status=${devRes.status}（200=可伪造，属开发模式预期；生产模式见 B5 强制密钥）`);

  // B5 生产模式无 JWT_SECRET 拒绝启动
  const serverDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "server");
  const prodEnv = { ...process.env, NODE_ENV: "production" };
  delete prodEnv.JWT_SECRET;
  const prodRun = spawnSync(process.execPath, ["--no-warnings", "index.js"], {
    cwd: serverDir, env: prodEnv, timeout: 8000, encoding: "utf8",
  });
  const prodOut = (prodRun.stdout || "") + (prodRun.stderr || "");
  ok("B5 生产模式无密钥拒绝启动", prodRun.status !== 0 && /JWT_SECRET/.test(prodOut));

  // ===== C. SQL 注入探测 =====
  const sqliPayloads = ["' OR '1'='1", "'; DROP TABLE users;--", "' UNION SELECT 1,2,3--", "admin'--"];
  let sqliSafe = true;
  for (const p of sqliPayloads) {
    const r = await fetch(base + "/api/auth/login", {
      method: "POST", headers: J, body: JSON.stringify({ email: p, password: "x" }),
    });
    const t = await r.text();
    if (r.status === 200 || r.status >= 500 || /SQLite|sql|syntax/i.test(t)) sqliSafe = false;
  }
  ok("C1 登录接口 SQLi 全部无效", sqliSafe);

  const searchRes = await fetch(base + "/api/admin/users?search=" + encodeURIComponent("'; DROP TABLE users;--"), { headers: AH });
  const searchData = await searchRes.json().catch(() => ({}));
  const usersAfter = await fetch(base + "/api/admin/users?limit=1", { headers: AH }).then((r) => r.json()).catch(() => ({}));
  ok("C2 搜索参数注入无效且表完好", searchRes.status === 200 && Array.isArray(usersAfter.users));

  const couponSqli = await fetch(base + "/api/coupons/check", {
    method: "POST", headers: UHdr,
    body: JSON.stringify({ code: "' UNION SELECT * FROM users--", planId: 1 }),
  });
  ok("C3 券码注入无效", couponSqli.status === 400);

  // ===== D. XSS 存储探测 =====
  const xss = "<script>alert('xss')</script><img src=x onerror=alert(1)>";
  const xTicket = await fetch(base + "/api/tickets", {
    method: "POST", headers: UHdr,
    body: JSON.stringify({ subject: xss, body: xss }),
  }).then((r) => r.json());
  const xRaw = await fetch(base + `/api/tickets/${xTicket.id}`, { headers: UHdr });
  const xct = xRaw.headers.get("content-type") || "";
  ok("D1 XSS 载荷仅以 JSON 回显（无 HTML 上下文）", xct.includes("application/json"));
  // JSON 中载荷被安全转义（< 编码为 \u003c 或原样存在于 JSON 字符串内，均不会被浏览器执行）
  const xBody = await xRaw.text();
  ok("D2 载荷在 JSON 字符串内（前端 Vue 插值自动转义兜底）", xBody.includes("alert"));

  console.log(results.join("\n"));
  console.log(process.exitCode ? "\n=== 第一批（A-D）有失败项 ===" : "\n=== 第一批（A-D）全部通过 ===");
  return { AH, U, UHdr };
}

// ================= 第二批：越权 / 输入滥用 / 业务逻辑 =================
async function run2({ AH, U, UHdr }) {
  console.log("\n========== 第二批：越权 / 输入滥用 / 业务逻辑 ==========\n");

  // ===== E. IDOR 越权矩阵 =====
  const V = await registerFresh("secV");
  const VHdr = { Authorization: "Bearer " + V.token, ...J };

  // V 创建工单和订单
  const vTicket = await fetch(base + "/api/tickets", {
    method: "POST", headers: VHdr,
    body: JSON.stringify({ subject: "V 的私有工单", body: "隐私内容" }),
  }).then((r) => r.json());
  const plans = await fetch(base + "/api/plans").then((r) => r.json());
  const vOrder = await fetch(base + "/api/orders", {
    method: "POST", headers: VHdr, body: JSON.stringify({ planId: plans.plans[0].id }),
  }).then((r) => r.json());

  // U 用自己的 token 访问 V 的资源
  const e1 = await fetch(base + `/api/tickets/${vTicket.id}`, { headers: UHdr });
  ok("E1 用户间工单越权被拒", e1.status === 404);
  const e2 = await fetch(base + `/api/orders/${vOrder.order.id}/pay`, { method: "POST", headers: UHdr });
  ok("E2 跨用户支付越权被拒", e2.status === 404);
  const e3 = await fetch(base + `/api/orders/${vOrder.order.id}/cancel`, { method: "POST", headers: UHdr });
  ok("E3 跨用户取消越权被拒", e3.status === 404);

  // 普通用户访问管理接口
  const e4 = await fetch(base + "/api/admin/stats", { headers: UHdr });
  ok("E4 普通用户访问管理接口 403", e4.status === 403);
  const e5 = await fetch(base + "/api/admin/users", { headers: UHdr });
  ok("E5 普通用户列用户 403", e5.status === 403);
  const e6 = await fetch(base + "/api/admin/export/users", { headers: UHdr });
  ok("E6 普通用户导出 403", e6.status === 403);

  // ===== F. 输入滥用 / 错误泄露 =====
  // F1 超大请求体 → 413（express.json limit 200kb）
  const hugeBody = JSON.stringify({ data: "x".repeat(300 * 1024) });
  const f1 = await fetch(base + "/api/tickets", {
    method: "POST", headers: UHdr, body: hugeBody,
  });
  ok("F1 超大请求体被拒 413", f1.status === 413, `status=${f1.status}`);

  // F2 畸形 JSON → 4xx 且无堆栈泄露
  const f2 = await fetch(base + "/api/auth/login", {
    method: "POST", headers: J, body: '{"email": broken',
  });
  const f2Text = await f2.text();
  ok("F2 畸形 JSON 返回 4xx", f2.status >= 400 && f2.status < 500, `status=${f2.status}`);
  ok("F3 错误响应无堆栈泄露", !/at\s+\w+\s*\(|\.js:\d+:\d+|node_modules|Error\n\s+at/.test(f2Text));

  // F4 路径穿越探测导出接口
  const f4 = await fetch(base + "/api/admin/export/..%2f..%2fetc", { headers: AH });
  ok("F4 导出路径穿越被拒", f4.status === 404);
  const f5 = await fetch(base + "/api/admin/export/users%00.txt", { headers: AH });
  ok("F5 导出空字节注入被拒", f5.status === 404);

  // F6 分页上限（防止 limit=999999 拖库）
  const f6 = await fetch(base + "/api/admin/users?limit=999999", { headers: AH }).then((r) => r.json());
  ok("F6 分页 limit 被封顶 100", f6.limit <= 100, `limit=${f6.limit}`);

  // ===== G. 业务逻辑：优惠券 max_uses 绕过（创建-支付窗口滥用）=====
  const gCode = "MAXU" + uid().toUpperCase().slice(0, 6);
  await fetch(base + "/api/admin/coupons", {
    method: "POST", headers: AH,
    body: JSON.stringify({ code: gCode, kind: "fixed", value: 5, minAmount: 0, maxUses: 1 }),
  });
  // 连建 3 单（创建时 used_count 未占用，全部通过校验）
  const gOrders = [];
  for (let i = 0; i < 3; i++) {
    const r = await fetch(base + "/api/orders", {
      method: "POST", headers: UHdr,
      body: JSON.stringify({ planId: plans.plans[0].id, couponCode: gCode }),
    }).then((r) => r.json());
    if (r.order) gOrders.push(r.order.id);
  }
  // 逐单支付：修复后，第 2 单起应被拒绝（券次数已用完）
  const gPayResults = [];
  for (const oid of gOrders) {
    const r = await fetch(base + `/api/orders/${oid}/pay`, { method: "POST", headers: UHdr });
    gPayResults.push(r.status);
  }
  const gCoupons = await fetch(base + "/api/admin/coupons", { headers: AH }).then((r) => r.json());
  const gCoupon = gCoupons.coupons.find((c) => c.code === gCode);
  const gPaidOk = gPayResults.filter((s) => s === 200).length;
  ok(
    "G1 max_uses=1 的券只能成功支付 1 单",
    gPaidOk === 1 && gCoupon.usedCount <= 1,
    `支付结果=${gPayResults.join(",")} used=${gCoupon?.usedCount}`
  );

  // G2 已停用/过期券在支付阶段也应被拒绝（创建后停用的券）
  const gCode2 = "STOP" + uid().toUpperCase().slice(0, 6);
  const g2Created = await fetch(base + "/api/admin/coupons", {
    method: "POST", headers: AH,
    body: JSON.stringify({ code: gCode2, kind: "fixed", value: 5, minAmount: 0 }),
  }).then((r) => r.json());
  const g2Order = await fetch(base + "/api/orders", {
    method: "POST", headers: UHdr,
    body: JSON.stringify({ planId: plans.plans[0].id, couponCode: gCode2 }),
  }).then((r) => r.json());
  // 停用该券（用创建响应里的真实 id）
  await fetch(base + `/api/admin/coupons/${g2Created.id}`, {
    method: "PUT", headers: AH, body: JSON.stringify({ active: false }),
  });
  const g2Pay = await fetch(base + `/api/orders/${g2Order.order.id}/pay`, { method: "POST", headers: UHdr });
  ok("G2 创建后停用的券支付被拒", g2Pay.status === 400, `status=${g2Pay.status}`);

  // ===== H. 邮箱大小写变体重复注册（刷券/刷邀请漏洞）=====
  const caseEmail = "Case" + uid() + "@Test.com";
  const cSend = await fetch(base + "/api/auth/send-code", {
    method: "POST", headers: J, body: JSON.stringify({ email: caseEmail }),
  }).then((r) => r.json());
  const c1 = await fetch(base + "/api/auth/register", {
    method: "POST", headers: J,
    body: JSON.stringify({ email: caseEmail, password: "password123", code: cSend.devCode }),
  });
  // 同一邮箱换大小写再注册（需要新验证码——但同邮箱冷却中，直接试错误码验证账号存在性）
  const cSend2 = await fetch(base + "/api/auth/send-code", {
    method: "POST", headers: J, body: JSON.stringify({ email: caseEmail.toLowerCase() }),
  });
  const c2Data = await cSend2.json().catch(() => ({}));
  const c2 = await fetch(base + "/api/auth/register", {
    method: "POST", headers: J,
    body: JSON.stringify({ email: caseEmail.toLowerCase(), password: "password123", code: c2Data.devCode }),
  });
  ok(
    "H1 大小写变体不能注册第二个账号",
    c1.status === 201 && (c2.status === 409 || c2.status === 400),
    `首次=${c1.status} 变体=${c2.status}`
  );

  console.log(results.join("\n"));
  console.log(process.exitCode ? "\n=== 第二批（E-H）有失败项 ===" : "\n=== 第二批（E-H）全部通过 ===");
  return { AH, U, UHdr };
}

// ================= 第三批：时序 / 并发竞态 / 限流绕过 =================
async function run3({ AH, U, UHdr }) {
  console.log("\n========== 第三批：时序 / 并发竞态 / 限流绕过 ==========\n");

  // ===== I. 登录时序侧信道（邮箱枚举）=====
  // 对「不存在邮箱」与「存在邮箱+错密码」各测 6 次，比较平均耗时
  const timeIt = async (body) => {
    const t0 = process.hrtime.bigint();
    await fetch(base + "/api/auth/login", { method: "POST", headers: J, body: JSON.stringify(body) });
    return Number(process.hrtime.bigint() - t0) / 1e6;
  };
  const ghostTimes = [], realTimes = [];
  for (let i = 0; i < 6; i++) {
    ghostTimes.push(await timeIt({ email: `ghost_${uid()}@nowhere.com`, password: "wrongpass" }));
    realTimes.push(await timeIt({ email: U.email, password: "wrongpass" }));
  }
  const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const gAvg = avg(ghostTimes), rAvg = avg(realTimes);
  const ratio = Math.max(gAvg, rAvg) / Math.max(0.001, Math.min(gAvg, rAvg));
  ok("I1 登录响应无显著时序差异（防邮箱枚举）", ratio < 3, `ghost=${gAvg.toFixed(1)}ms real=${rAvg.toFixed(1)}ms ratio=${ratio.toFixed(2)}`);

  // ===== J. 并发竞态 =====
  // J1 同一订单并发支付 ×5：只能成功 1 次（防重复返佣/重复到期）
  const plans = await fetch(base + "/api/plans").then((r) => r.json());
  const jOrder = await fetch(base + "/api/orders", {
    method: "POST", headers: UHdr, body: JSON.stringify({ planId: plans.plans[0].id }),
  }).then((r) => r.json());
  const jResults = await Promise.all(
    Array.from({ length: 5 }, () =>
      fetch(base + `/api/orders/${jOrder.order.id}/pay`, { method: "POST", headers: UHdr }).then((r) => r.status)
    )
  );
  const jOk = jResults.filter((s) => s === 200).length;
  ok("J1 同订单并发支付仅 1 次成功", jOk === 1, `结果=${jResults.join(",")}`);

  // J2 同一限量券的两张订单并发支付：只能 1 单享折扣
  const jCode = "RACE" + uid().toUpperCase().slice(0, 6);
  await fetch(base + "/api/admin/coupons", {
    method: "POST", headers: AH,
    body: JSON.stringify({ code: jCode, kind: "fixed", value: 5, minAmount: 0, maxUses: 1 }),
  });
  const jo1 = await fetch(base + "/api/orders", {
    method: "POST", headers: UHdr, body: JSON.stringify({ planId: plans.plans[0].id, couponCode: jCode }),
  }).then((r) => r.json());
  const jo2 = await fetch(base + "/api/orders", {
    method: "POST", headers: UHdr, body: JSON.stringify({ planId: plans.plans[0].id, couponCode: jCode }),
  }).then((r) => r.json());
  const jRace = await Promise.all(
    [jo1.order.id, jo2.order.id].map((oid) =>
      fetch(base + `/api/orders/${oid}/pay`, { method: "POST", headers: UHdr }).then((r) => r.status)
    )
  );
  const jRaceOk = jRace.filter((s) => s === 200).length;
  ok("J2 限量券并发支付仅 1 单成功", jRaceOk === 1, `结果=${jRace.join(",")}`);

  // ===== K. X-Forwarded-For 伪造绕过限流（应失败——限流用真实连接 IP）=====
  let k429 = false;
  for (let i = 0; i < 35; i++) {
    const r = await fetch(base + "/api/auth/login", {
      method: "POST",
      headers: { ...J, "X-Forwarded-For": `10.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}` },
      body: JSON.stringify({ email: `xff_${uid()}@ghost.com`, password: "x" }),
    });
    if (r.status === 429) { k429 = true; break; }
  }
  ok("K1 伪造 XFF 无法绕过 IP 限流", k429, k429 ? "第 35 次内触发 429" : "35 次伪造 IP 仍未触发");

  console.log(results.join("\n"));
  console.log(process.exitCode ? "\n=== 第三批（I-K）有失败项 ===" : "\n=== 第三批（I-K）全部通过 ===");
  return { AH, U, UHdr };
}

// ================= 第四批：侧信道 / 污染 / 资源耗尽 =================
async function run4({ AH, U, UHdr }) {
  console.log("\n========== 第四批：侧信道 / 污染 / 资源耗尽 ==========\n");

  // ===== L. 注册接口计时侧信道（已注册 409 vs 新注册 201 的耗时差 → 邮箱枚举）=====
  // 用 admin 邮箱做「已注册」样本（发码→注册必得 409），新邮箱做「未注册」样本
  const adminSend = await fetch(base + "/api/auth/send-code", {
    method: "POST", headers: J, body: JSON.stringify({ email: "admin@example.com" }),
  }).then((r) => r.json()).catch(() => ({}));

  if (!adminSend.devCode) {
    info("L1 注册计时侧信道", "跳过（admin 邮箱发码冷却中，重启后端后可测）");
  } else {
    const timeReg = async (email, code) => {
      const t0 = process.hrtime.bigint();
      const r = await fetch(base + "/api/auth/register", {
        method: "POST", headers: J,
        body: JSON.stringify({ email, password: "password123", code }),
      });
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      return { ms, status: r.status };
    };
    // 「已注册」样本只能测 1 次（验证码一次性，消费后再试走无 scrypt 的快速失败路径）
    const eSample = (await timeReg("admin@example.com", adminSend.devCode)).ms;
    const freshTimes = [];
    for (let i = 0; i < 3; i++) {
      const fe = `timing_${uid()}@test.com`.toLowerCase();
      const fs_ = await fetch(base + "/api/auth/send-code", {
        method: "POST", headers: J, body: JSON.stringify({ email: fe }),
      }).then((r) => r.json());
      freshTimes.push((await timeReg(fe, fs_.devCode)).ms);
    }
    // 取最小值作为新注册路径的稳定耗时（剔除首次 JIT 预热噪声）
    const fMin = Math.min(...freshTimes);
    // 判定：409 路径不应显著快于新注册路径（下限 0.2×，说明 scrypt 计时均衡生效）；
    // 也不应显著慢于（上限 3×，说明没有额外开销）。修复前 409≈3ms vs 新注册≈60ms+ → ratio≈0.05 触发下限失败
    const okLower = eSample > fMin * 0.2;
    const okUpper = eSample < fMin * 3;
    ok("L1 注册接口无计时侧信道（防邮箱枚举）", okLower && okUpper,
      `已注册=${eSample.toFixed(1)}ms 新注册最小=${fMin.toFixed(1)}ms`);
  }

  // ===== M. 批量赋值（注册时塞 role=admin 能否提权）=====
  const mEmail = `mass_${uid()}@test.com`.toLowerCase();
  const mSend = await fetch(base + "/api/auth/send-code", {
    method: "POST", headers: J, body: JSON.stringify({ email: mEmail }),
  }).then((r) => r.json());
  const mReg = await fetch(base + "/api/auth/register", {
    method: "POST", headers: J,
    body: JSON.stringify({ email: mEmail, password: "password123", code: mSend.devCode, role: "admin", id: 1 }),
  });
  const mBody = await mReg.json().catch(() => ({}));
  const roleInjected = mReg.status === 201 && mBody.user?.role === "admin";
  ok("M1 注册批量赋值 role/id 注入无效", !roleInjected,
    mReg.status === 201 ? `响应 role=${mBody.user?.role}` : `status=${mReg.status}`);

  // ===== N. 深层 JSON 嵌套 DoS =====
  const deep = "[".repeat(90000) + "]".repeat(90000); // ~180KB < 200kb 限制
  let nAlive = true;
  try {
    await fetch(base + "/api/auth/login", {
      method: "POST", headers: J, body: deep,
    });
  } catch { nAlive = false; }
  const health = await fetch(base + "/api/health").then((r) => r.ok).catch(() => false);
  ok("N1 深层嵌套 JSON 不击垮服务", nAlive && health);

  // ===== O. 原型污染探测 =====
  for (const payload of ['{"__proto__":{"polluted":true}}', '{"constructor":{"prototype":{"polluted2":1}}}']) {
    try {
      await fetch(base + "/api/auth/login", { method: "POST", headers: J, body: payload });
    } catch { /* ignore */ }
  }
  const oHealth = await fetch(base + "/api/health").then((r) => r.ok).catch(() => false);
  const oSettings = await fetch(base + "/api/settings").then((r) => r.json()).catch(() => null);
  ok("O1 原型污染载荷无效且服务正常", oHealth && !!oSettings && !("polluted" in (oSettings.settings || {})));

  // ===== P. 设置项超长值（前台撑爆 / 存储滥用）=====
  const pLong = await fetch(base + "/api/admin/settings", {
    method: "PUT", headers: AH,
    body: JSON.stringify({ settings: { notice: "x".repeat(3000) } }),
  });
  ok("P1 设置项超长被拒 400", pLong.status === 400, `status=${pLong.status}`);
  const pOrig = await fetch(base + "/api/admin/settings", { headers: AH }).then((r) => r.json());
  const pOk = await fetch(base + "/api/admin/settings", {
    method: "PUT", headers: AH,
    body: JSON.stringify({ settings: { notice: "安全审计临时值" } }),
  });
  ok("P2 正常长度设置可写入", pOk.ok);
  // 还原
  await fetch(base + "/api/admin/settings", {
    method: "PUT", headers: AH,
    body: JSON.stringify({ settings: { notice: pOrig.settings?.notice || "" } }),
  });

  // ===== Q. HTTP 参数污染 =====
  const qRes = await fetch(base + "/api/admin/users?page=1&page=2&limit=5&limit=99999", { headers: AH });
  const qData = await qRes.json().catch(() => ({}));
  ok("Q1 重复查询参数不导致异常", qRes.status === 200 && Array.isArray(qData.users));

  // ===== R. CSP 头 =====
  const rRes = await fetch(base + "/api/health");
  const csp = rRes.headers.get("content-security-policy") || "";
  ok("R1 API 响应带 CSP 头", csp.includes("default-src 'none'"));

  // ===== S. 生产环境弱密钥拒绝启动 =====
  const serverDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "server");
  const weakEnv = { ...process.env, NODE_ENV: "production", JWT_SECRET: "short123" };
  const weakRun = spawnSync(process.execPath, ["--no-warnings", "index.js"], {
    cwd: serverDir, env: weakEnv, timeout: 8000, encoding: "utf8",
  });
  const weakOut = (weakRun.stdout || "") + (weakRun.stderr || "");
  ok("S1 生产环境弱密钥（<32位）拒绝启动", weakRun.status !== 0 && /32/.test(weakOut));

  console.log(results.join("\n"));
  console.log(process.exitCode ? "\n=== 全部批次存在失败项 ===" : "\n=== 深层审计全部通过（含第四批）===");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run()
    .then(run2)
    .then(run3)
    .then(run4)
    .catch((e) => { console.error("审计脚本异常:", e.message); process.exitCode = 1; });
}