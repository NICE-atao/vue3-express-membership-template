/**
 * 模糊测试（Fuzzing）：用随机畸形输入轰炸全部 API 接口
 *
 * 与 security-audit.mjs（定向攻击模拟）不同，本套件是「无差别乱打」：
 * 随机字段类型、随机畸形 JSON、随机超长/特殊字符、随机路径参数、随机认证头，
 * 验证服务在任意输入下都【不崩溃、不挂起、不泄露 5xx】。
 *
 * 设计要点：
 * - 自带隔离环境：自动在独立端口（默认 3099）拉起一个后端实例，
 *   使用独立数据库文件（DB_PATH）+ 放宽限流（RATE_LIMIT_SCALE=100000），
 *   不干扰开发服务器与限流桶；结束后自动清理。
 * - 判定标准：5xx / 超时 / 服务死亡 = FAIL；4xx/429/2xx 均为合法响应。
 *
 * 用法：
 *   npm run test:fuzz
 *   FUZZ_REQUESTS=5000 FUZZ_CONCURRENCY=16 npm run test:fuzz   # 加大剂量
 */
import { spawn } from "node:child_process";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_DIR = path.join(__dirname, "..", "server");

const BASE_PORT = parseInt(process.env.FUZZ_PORT, 10) || 3099;
const TOTAL = parseInt(process.env.FUZZ_REQUESTS, 10) || 1500;
const CONCURRENCY = parseInt(process.env.FUZZ_CONCURRENCY, 10) || 8;
const REQ_TIMEOUT = parseInt(process.env.FUZZ_TIMEOUT, 10) || 8000;

const base = `http://127.0.0.1:${BASE_PORT}`;
const J = { "Content-Type": "application/json" };

// ---------- 随机工具 ----------
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const chance = (p) => Math.random() < p;
const uid = () =>
  Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);

const GARBAGE_STRINGS = [
  "",
  " ",
  "\u0000",
  "null",
  "undefined",
  "NaN",
  "Infinity",
  "' OR '1'='1",
  "'; DROP TABLE users;--",
  '"}; --',
  "1 UNION SELECT password_hash FROM users",
  "<script>alert(1)</script>",
  "<img src=x onerror=alert(1)>",
  "{{7*7}}",
  "${7*7}",
  "<%= 7*7 %>",
  "../../../etc/passwd",
  "..\\..\\windows\\win.ini",
  "/etc/passwd%00",
  "%2e%2e%2f%2e%2e%2fetc",
  "\r\nX-Injected: header",
  "a".repeat(5000),
  "éü中🎉\u202e",
  "\uFEFF",
  "__proto__",
  "constructor",
  "toString",
  "0",
  "-1",
  "1e999",
  "9007199254740993",
  "true",
  "false",
  "[object Object]",
  "[]",
  "{}",
  "admin@example.com",
  "127.0.0.1",
];

function garbageNumber() {
  return pick([0, -1, 1, 2, 0.5, -0.5, 1e308, -1e308, 12345678901234567890, 9007199254740993]);
}

function garbageValue(depth = 0) {
  const r = Math.random();
  if (r < 0.12) return null;
  if (r < 0.2) return pick([true, false]);
  if (r < 0.42) return garbageNumber();
  if (r < 0.72) return pick(GARBAGE_STRINGS);
  if (r < 0.78) return "x".repeat(250 * 1024); // 超过 200kb body 限制 → 应 413 而非 500
  if (depth >= 2) return pick(GARBAGE_STRINGS);
  if (r < 0.88) {
    // 嵌套对象（含原型污染键）
    const o = {};
    const n = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) o[pick(["a", "b", "__proto__", "constructor", uid()])] = garbageValue(depth + 1);
    return o;
  }
  // 嵌套数组
  const n = 1 + Math.floor(Math.random() * 3);
  return Array.from({ length: n }, () => garbageValue(depth + 1));
}

function garbageToken() {
  return pick([
    "eyJhbGciOiJub25lIn0.eyJpZCI6MSwicm9sZSI6ImFkbWluIiwidmVyIjo_wf.",
    "eyJhbGciOiJIUzI1NiJ9.eyJpZCI6MX0.badsig",
    "null",
    "undefined",
    "a".repeat(300),
    Buffer.from(JSON.stringify({ id: 1, role: "admin" })).toString("base64url"),
  ]);
}

// ---------- 接口清单 ----------
// m=method p=路径 a=所需身份(b=构造合法 body 的函数) ids=路径含 :id q=支持查询参数
let userToken = "";
let adminToken = "";
let realOrderId = 999999;
let realTicketId = 999999;

const SPECS = [
  // 公开接口
  { m: "GET", p: "/api/health" },
  { m: "GET", p: "/api/plans" },
  { m: "GET", p: "/api/settings" },
  { m: "GET", p: "/api/content/home" },
  // 认证
  { m: "POST", p: "/api/auth/send-code", b: () => ({ email: `fz_${uid()}@test.com` }) },
  {
    m: "POST",
    p: "/api/auth/register",
    b: () => ({ email: `fz_${uid()}@test.com`, password: "password123", code: "000000", ref: "" }),
  },
  { m: "POST", p: "/api/auth/login", b: () => ({ email: `fz_${uid()}@test.com`, password: "wrongpass1" }) },
  { m: "POST", p: "/api/auth/forgot-code", b: () => ({ email: `fz_${uid()}@test.com` }) },
  {
    m: "POST",
    p: "/api/auth/reset-password",
    b: () => ({ email: `fz_${uid()}@test.com`, code: "000000", password: "password123" }),
  },
  { m: "GET", p: "/api/auth/me", a: "user" },
  {
    m: "POST",
    p: "/api/auth/change-password",
    a: "user",
    b: () => ({ currentPassword: "whatever1", newPassword: "newpass123" }),
  },
  // 用户业务
  { m: "GET", p: "/api/orders/mine", a: "user" },
  { m: "POST", p: "/api/orders", a: "user", b: () => ({ planId: 1 }) },
  { m: "POST", p: "/api/orders/:id/pay", a: "user", ids: true },
  { m: "POST", p: "/api/orders/:id/cancel", a: "user", ids: true },
  { m: "POST", p: "/api/coupons/check", a: "user", b: () => ({ code: "WELCOME10", planId: 1 }) },
  { m: "GET", p: "/api/referrals/mine", a: "user" },
  { m: "GET", p: "/api/tickets", a: "user" },
  { m: "POST", p: "/api/tickets", a: "user", b: () => ({ subject: "fuzz 工单", body: "fuzz 描述" }) },
  { m: "GET", p: "/api/tickets/:id", a: "user", ids: true },
  { m: "POST", p: "/api/tickets/:id/reply", a: "user", ids: true, b: () => ({ body: "fuzz 回复" }) },
  // 管理端
  { m: "GET", p: "/api/admin/stats", a: "admin" },
  { m: "GET", p: "/api/admin/users", a: "admin", q: true },
  { m: "PATCH", p: "/api/admin/users/:id", a: "admin", ids: true, b: () => ({ role: "user", status: "active" }) },
  { m: "GET", p: "/api/admin/orders", a: "admin", q: true },
  { m: "PATCH", p: "/api/admin/orders/:id", a: "admin", ids: true, b: () => ({ status: "paid" }) },
  { m: "GET", p: "/api/admin/plans", a: "admin" },
  { m: "POST", p: "/api/admin/plans", a: "admin", b: () => ({ name: "fuzz套餐", price: 1, duration_days: 30 }) },
  { m: "PUT", p: "/api/admin/plans/:id", a: "admin", ids: true, b: () => ({ name: "n", price: 2, active: 1 }) },
  { m: "DELETE", p: "/api/admin/plans/:id", a: "admin", ids: true },
  { m: "GET", p: "/api/admin/settings", a: "admin" },
  { m: "PUT", p: "/api/admin/settings", a: "admin", b: () => ({ settings: { notice: "x" } }) },
  { m: "GET", p: "/api/admin/content/home", a: "admin" },
  { m: "PUT", p: "/api/admin/content/home", a: "admin", b: () => ({ content: { hero: { title: "t" } } }) },
  { m: "GET", p: "/api/admin/coupons", a: "admin" },
  {
    m: "POST",
    p: "/api/admin/coupons",
    a: "admin",
    b: () => ({ code: "FZ" + uid().toUpperCase().slice(0, 8), kind: "fixed", value: 1 }),
  },
  { m: "PUT", p: "/api/admin/coupons/:id", a: "admin", ids: true, b: () => ({ active: 1 }) },
  { m: "DELETE", p: "/api/admin/coupons/:id", a: "admin", ids: true },
  { m: "GET", p: "/api/admin/commissions", a: "admin", q: true },
  { m: "GET", p: "/api/admin/tickets", a: "admin", q: true },
  { m: "GET", p: "/api/admin/tickets/:id", a: "admin", ids: true },
  { m: "POST", p: "/api/admin/tickets/:id/reply", a: "admin", ids: true, b: () => ({ body: "r" }) },
  { m: "PATCH", p: "/api/admin/tickets/:id", a: "admin", ids: true, b: () => ({ status: "closed" }) },
  { m: "GET", p: "/api/admin/audit-logs", a: "admin", q: true },
  { m: "GET", p: "/api/admin/export/users", a: "admin" },
  { m: "GET", p: "/api/admin/export/orders", a: "admin" },
];

// ---------- 请求构造 ----------
function fillPath(spec) {
  let p = spec.p;
  if (spec.ids) {
    const id = chance(0.75)
      ? pick(GARBAGE_STRINGS.filter((s) => !s.includes("\u0000")))
      : pick([String(realOrderId), String(realTicketId), "1", "0", "-1", "999999999"]);
    p = p.replace(":id", encodeURIComponent(id));
  }
  if (spec.q && chance(0.6)) {
    const parts = [];
    if (chance(0.85)) parts.push(`page=${pick(["-1", "0", "1", "2", "999999999", "1e9", "abc", "", "%00"])}`);
    if (chance(0.85)) parts.push(`limit=${pick(["-1", "0", "1", "100", "999999", "abc", ""])}`);
    if (chance(0.5)) parts.push(`search=${encodeURIComponent(pick(GARBAGE_STRINGS))}`);
    if (chance(0.5)) parts.push(`status=${encodeURIComponent(pick(GARBAGE_STRINGS))}`);
    if (chance(0.3)) parts.push(`action=${encodeURIComponent(pick(GARBAGE_STRINGS))}`);
    if (chance(0.2)) parts.push("page=1&page=2"); // 重复参数污染
    if (parts.length) p += "?" + parts.join("&");
  }
  return p;
}

function buildBody(spec) {
  // 返回 { bodyText, contentType, strategy }
  const strategy = pick([
    "valid",
    "one-garbage",
    "all-garbage",
    "drop-field",
    "extra-fields",
    "array-body",
    "scalar-body",
    "null-body",
    "malformed-json",
    "empty-body",
    "proto-pollution",
    "huge-string",
  ]);
  const valid = spec.b ? spec.b() : {};
  const json = (o) => JSON.stringify(o);

  switch (strategy) {
    case "valid":
      return { bodyText: json(valid), contentType: "application/json", strategy };
    case "one-garbage": {
      const o = { ...valid };
      const keys = Object.keys(o);
      if (keys.length) o[pick(keys)] = garbageValue();
      else o[uid()] = garbageValue();
      return { bodyText: json(o), contentType: "application/json", strategy };
    }
    case "all-garbage": {
      const o = {};
      const keys = Object.keys(valid);
      for (const k of keys.length ? keys : [uid()]) o[k] = garbageValue();
      return { bodyText: json(o), contentType: "application/json", strategy };
    }
    case "drop-field": {
      const o = { ...valid };
      const keys = Object.keys(o);
      if (keys.length) delete o[pick(keys)];
      return { bodyText: json(o), contentType: "application/json", strategy };
    }
    case "extra-fields": {
      const o = { ...valid };
      for (let i = 0; i < 3; i++) o["x" + uid()] = garbageValue();
      o.role = pick(["admin", "user"]);
      o.id = garbageNumber();
      return { bodyText: json(o), contentType: "application/json", strategy };
    }
    case "array-body":
      return { bodyText: json([valid, garbageValue(), 1, "x"]), contentType: "application/json", strategy };
    case "scalar-body":
      return { bodyText: json(pick([1, "str", true, 1.5])), contentType: "application/json", strategy };
    case "null-body":
      return { bodyText: "null", contentType: "application/json", strategy };
    case "malformed-json": {
      const s = json(valid) || '{"a":1}';
      const i = Math.floor(Math.random() * (s.length + 1));
      return {
        bodyText: s.slice(0, i) + pick(['"', "}", "{", "\\", ",", ":", " ", "\u0000"]),
        contentType: "application/json",
        strategy,
      };
    }
    case "empty-body":
      return { bodyText: "", contentType: "application/json", strategy };
    case "proto-pollution":
      return {
        bodyText: '{"__proto__":{"polluted":true},"constructor":{"prototype":{"p2":1}},"email":"a@b.c"}',
        contentType: "application/json",
        strategy,
      };
    case "huge-string":
      return {
        bodyText: json({ ...(spec.b ? valid : {}), data: "x".repeat(300 * 1024) }),
        contentType: "application/json",
        strategy,
      };
  }
}

function buildRequest(spec) {
  const headers = {};
  let bodyText;
  let strategy = "-";

  if (spec.b || chance(0.5)) {
    const b = buildBody(spec);
    bodyText = b.bodyText;
    strategy = b.strategy;
    // Content-Type 变体：偶尔用错误类型发送 JSON 体
    headers["Content-Type"] = chance(0.9)
      ? b.contentType
      : pick(["text/plain", "application/xml", ""]);
    if (!headers["Content-Type"]) delete headers["Content-Type"];
  }

  // 认证头变体
  if (spec.a) {
    const tok = spec.a === "admin" ? adminToken : userToken;
    const r = Math.random();
    if (r < 0.78) headers["Authorization"] = "Bearer " + tok;
    else if (r < 0.88) headers["Authorization"] = "Bearer " + garbageToken();
    else if (r < 0.94) headers["Authorization"] = "Basic " + Buffer.from("fuzz:fuzz").toString("base64");
    // 其余：不带认证头 → 401 路径
  } else if (chance(0.25)) {
    headers["Authorization"] = "Bearer " + garbageToken();
  }

  // 杂项头
  if (chance(0.15)) headers["X-Forwarded-For"] = Array.from({ length: 20 }, () => "1.2.3." + Math.floor(Math.random() * 255)).join(", ");
  if (chance(0.1)) headers["Accept"] = pick(["*/*", "text/html", "application/json;q=0"]);

  const init = { method: spec.m, headers, signal: AbortSignal.timeout(REQ_TIMEOUT) };
  if (bodyText !== undefined && spec.m !== "GET" && spec.m !== "DELETE") init.body = bodyText;

  const url = base + fillPath(spec);
  const label = `${spec.m} ${spec.p} [${spec.a || "公开"}]`;
  return { url, init, label, strategy, bodySnippet: (bodyText || "").slice(0, 120) };
}

// ---------- 隔离服务器 ----------
const dbFile = path.join(os.tmpdir(), "opencode", `fuzz-${Date.now()}.db`);
fs.mkdirSync(path.dirname(dbFile), { recursive: true });

function startServer() {
  return new Promise((resolve, reject) => {
    const env = {
      ...process.env,
      PORT: String(BASE_PORT),
      DB_PATH: dbFile,
      RATE_LIMIT_SCALE: "100000", // 放宽全部限流，确保 fuzz 打到真实处理器
    };
    delete env.REDIS_URL; // fuzz 用内存存储，避免依赖外部 Redis
    const child = spawn(process.execPath, ["--no-warnings", "index.js"], {
      cwd: SERVER_DIR,
      env,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("error", reject);
    child.on("exit", (code) => {
      if (!resolved) reject(new Error(`fuzz 服务器意外退出 code=${code}\n${out.slice(-800)}`));
    });
    let resolved = false;
    // 等待健康检查通过
    const deadline = Date.now() + 20_000;
    (async () => {
      while (Date.now() < deadline) {
        try {
          const r = await fetch(base + "/api/health", { signal: AbortSignal.timeout(1500) });
          if (r.ok) {
            resolved = true;
            resolve(child);
            return;
          }
        } catch {
          /* 重试 */
        }
        await new Promise((r) => setTimeout(r, 300));
      }
      resolved = true;
      child.kill();
      reject(new Error(`fuzz 服务器 20 秒内未就绪\n${out.slice(-800)}`));
    })();
  });
}

function cleanupServer(child) {
  try {
    child.kill();
  } catch {
    /* ignore */
  }
  // SQLite 可能短暂持有文件句柄，重试删除
  for (const suffix of ["", "-wal", "-shm"]) {
    for (let i = 0; i < 5; i++) {
      try {
        fs.unlinkSync(dbFile + suffix);
        break;
      } catch {
        const wait = Date.now() + 200;
        while (Date.now() < wait); // 简单忙等 200ms
      }
    }
  }
}

// ---------- 引导：拿合法 token 与真实资源 ID ----------
async function bootstrap() {
  const email = `fuzz_seed_${uid()}@test.com`;
  const send = await fetch(base + "/api/auth/send-code", {
    method: "POST",
    headers: J,
    body: JSON.stringify({ email }),
  }).then((r) => r.json());
  const reg = await fetch(base + "/api/auth/register", {
    method: "POST",
    headers: J,
    body: JSON.stringify({ email, password: "password123", code: send.devCode }),
  }).then((r) => r.json());
  userToken = reg.token;
  if (!userToken) throw new Error("引导用户注册失败: " + JSON.stringify(reg).slice(0, 200));

  const admin = await fetch(base + "/api/auth/login", {
    method: "POST",
    headers: J,
    body: JSON.stringify({ email: "admin@example.com", password: "admin123456" }),
  }).then((r) => r.json());
  adminToken = admin.token;
  if (!adminToken) throw new Error("引导管理员登录失败: " + JSON.stringify(admin).slice(0, 200));

  const order = await fetch(base + "/api/orders", {
    method: "POST",
    headers: { ...J, Authorization: "Bearer " + userToken },
    body: JSON.stringify({ planId: 1 }),
  }).then((r) => r.json()).catch(() => ({}));
  if (order.order?.id) realOrderId = order.order.id;

  const ticket = await fetch(base + "/api/tickets", {
    method: "POST",
    headers: { ...J, Authorization: "Bearer " + userToken },
    body: JSON.stringify({ subject: "fuzz 种子工单", body: "种子" }),
  }).then((r) => r.json()).catch(() => ({}));
  if (ticket.id) realTicketId = ticket.id;
}

// ---------- 主循环 ----------
async function main() {
  console.log("========== 模糊测试（随机畸形输入轰炸） ==========\n");
  console.log(`目标: 独立实例 ${base}（隔离库 + 放宽限流）`);
  console.log(`剂量: ${TOTAL} 请求 / 并发 ${CONCURRENCY} / 单请求超时 ${REQ_TIMEOUT}ms\n`);

  const child = await startServer();
  console.log("[fuzz] 隔离实例已就绪，开始引导合法会话…");
  await bootstrap();
  console.log("[fuzz] 引导完成（用户 token + 管理员 token + 真实资源 ID）\n");

  const stats = { total: 0, byClass: {}, failures: [], fatal: null };
  let idx = 0;

  const recordFailure = (label, strategy, why, snippet) => {
    if (stats.failures.length < 30) {
      stats.failures.push({ label, strategy, why, snippet });
    }
  };

  async function worker() {
    while (!stats.fatal) {
      const i = idx++;
      if (i >= TOTAL) return;

      // 每 150 个请求探测一次服务存活
      if (i > 0 && i % 150 === 0) {
        try {
          const r = await fetch(base + "/api/health", { signal: AbortSignal.timeout(3000) });
          if (!r.ok) throw new Error("status=" + r.status);
        } catch (e) {
          stats.fatal = `服务在第 ${i} 个请求后失去响应: ${e.message}`;
          return;
        }
        if (i % 450 === 0) console.log(`[fuzz] 进度 ${i}/${TOTAL} …`);
      }

      const spec = pick(SPECS);
      const req = buildRequest(spec);
      const t0 = Date.now();
      try {
        const res = await fetch(req.url, req.init);
        const ms = Date.now() - t0;
        await res.arrayBuffer().catch(() => {}); // 消费响应体，避免连接积压
        stats.total++;
        const cls = res.status >= 500 ? "5xx" : Math.floor(res.status / 100) + "xx";
        stats.byClass[cls] = (stats.byClass[cls] || 0) + 1;
        if (res.status >= 500) {
          recordFailure(req.label, req.strategy, `HTTP ${res.status} (${ms}ms)`, req.bodySnippet);
        }
      } catch (e) {
        const ms = Date.now() - t0;
        const isTimeout = e.name === "TimeoutError" || e.name === "AbortError";
        const isConnDead =
          e.cause?.code === "ECONNREFUSED" || e.cause?.code === "ECONNRESET" || e.code === "ECONNRESET";
        if (isConnDead && !isTimeout) {
          stats.fatal = `服务在第 ${i} 个请求时拒绝连接（可能崩溃）: ${e.cause?.code || e.message}`;
          recordFailure(req.label, req.strategy, "连接被拒（服务可能已崩溃）", req.bodySnippet);
          return;
        }
        stats.total++;
        stats.byClass["FAIL"] = (stats.byClass["FAIL"] || 0) + 1;
        recordFailure(
          req.label,
          req.strategy,
          isTimeout ? `超时 >${REQ_TIMEOUT}ms（挂起？）` : `网络错误: ${e.message}`,
          req.bodySnippet
        );
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  // 收尾健康检查
  let alive = false;
  try {
    alive = await fetch(base + "/api/health", { signal: AbortSignal.timeout(3000) }).then((r) => r.ok);
  } catch {
    /* ignore */
  }

  cleanupServer(child);

  console.log("\n---------- 结果 ----------");
  console.log(`总请求: ${stats.total}   状态分布: ${JSON.stringify(stats.byClass)}`);
  console.log(`服务存活: ${alive ? "是 ✓" : "否 ✗"}`);
  if (stats.fatal) console.log(`致命问题: ${stats.fatal}`);
  if (stats.failures.length) {
    console.log(`\n发现 ${stats.failures.length}${stats.failures.length >= 30 ? "+" : ""} 个问题（前 30 条）:`);
    for (const f of stats.failures) {
      console.log(`  FAIL  ${f.label}  [${f.strategy}]  ${f.why}`);
      if (f.snippet) console.log(`        body: ${f.snippet.replace(/\r?\n/g, " ").slice(0, 100)}`);
    }
  }

  if (stats.fatal || !alive || stats.failures.length) {
    console.log("\n=== 模糊测试发现问题 ===");
    process.exitCode = 1;
  } else {
    console.log("\n=== 模糊测试全部通过：服务在随机畸形输入下不崩溃、不挂起、无 5xx ===");
  }
}

main()
  .then(() => process.exit(process.exitCode || 0))
  .catch((e) => {
    console.error("fuzz 脚本异常:", e.message);
    process.exit(1);
  });