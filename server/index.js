/**
 * 精靈學院官网后端 API
 * 提供：用户注册/登录、套餐列表、订单创建/支付（模拟）
 */
import express from "express";
import cors from "cors";
import crypto from "node:crypto";
import { db } from "./db.js";
import { getHomeContent, setHomeContent } from "./content.js";
import { checkCoupon, consumeCouponUse } from "./coupons.js";
import { generateReferralCode, calcCommission, REFERRAL_RATE } from "./referral.js";
import { sendVerifyCodeEmail, smtpEnabled } from "./mailer.js";
import { createLimiterStore } from "./ratelimit.js";
import {
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  requireAuth as requireAuthBase,
  DUMMY_HASH,
} from "./auth.js";

const app = express();
const PORT = process.env.PORT || 3001;

// ---------- 安全基线 ----------
app.disable("x-powered-by");

// CORS：默认放行（开发），生产通过 CORS_ORIGIN 环境变量配置白名单（逗号分隔）
app.use(
  cors({
    origin: process.env.CORS_ORIGIN
      ? process.env.CORS_ORIGIN.split(",").map((s) => s.trim())
      : true,
  })
);

app.use(express.json({ limit: "200kb" }));

// 基础安全响应头
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  // API 响应不应作为页面渲染：禁止一切资源加载与嵌入（前端页面由静态服务器另行配置 CSP）
  res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'self'");
  next();
});

// ---------- 限流与账号锁定（可插拔存储） ----------
// 默认进程内存（零依赖）；设置 REDIS_URL 后改用 Redis——多实例部署时
// 限流/账号锁定必须跨进程共享，否则攻击者把流量分散到 N 个实例即绕过 N 倍配额。
// 存储故障自动回退/放行（fail-open）：限流层自身故障绝不允许拖垮主业务。
const limiter = await createLimiterStore();

// 限流配额缩放系数（默认 1 = 生产配额）。模糊测试可设 RATE_LIMIT_SCALE=100000
// 放宽全部限流以获得完整接口覆盖；⚠️ 生产环境切勿调大。
const RATE_LIMIT_SCALE = Math.max(1, parseFloat(process.env.RATE_LIMIT_SCALE) || 1);

// 获取客户端真实 IP。
// ★ 安全要点：X-Forwarded-For 是客户端可伪造的请求头！只有当服务部署在
//   可信反向代理（Nginx 等）之后、且设置 TRUST_PROXY=1 时才信任该头，
//   否则一律使用 TCP 连接的对端地址——防止攻击者伪造 IP 绕过限流。
const TRUST_PROXY = process.env.TRUST_PROXY === "1";
function clientIp(req) {
  if (TRUST_PROXY) {
    const xff = req.headers["x-forwarded-for"];
    if (xff) return String(xff).split(",")[0].trim();
  }
  return req.socket?.remoteAddress || "unknown";
}

function rateLimit(windowMs, max, keyPrefix) {
  const effMax = Math.ceil(max * RATE_LIMIT_SCALE);
  return async (req, res, next) => {
    try {
      const ip = clientIp(req);
      const r = await limiter.hit(`${keyPrefix}:${ip}`, windowMs, effMax);
      if (!r.allowed) {
        res.setHeader(
          "Retry-After",
          String(Math.max(1, Math.ceil((r.resetAt - Date.now()) / 1000)))
        );
        return res.status(429).json({ error: "操作过于频繁，请稍后再试" });
      }
      next();
    } catch {
      next(); // 存储故障放行（fail-open），不让限流层拖垮服务
    }
  };
}

// 全局兜底限流：所有 /api 请求（防止未知接口被脚本狂刷/DoS）。
// 各敏感接口另有更细的专属限流。
app.use("/api", rateLimit(60_000, 300, "global"));

// ---------- 入参类型加固 ----------
// node:sqlite 只接受 null/数字/字符串/BigInt/二进制；undefined/对象/数组直接传入会
// 抛异常 → 500（模糊测试实测发现）。凡 body 派生的值进入 SQL 前必须先经以下转换。
// scrypt 同样只接受字符串：密码字段必须先做 typeof 校验。
const asStr = (v, fallback = "") =>
  typeof v === "string" ? v : v == null ? fallback : String(v);
const asInt = (v) => {
  const n = Number(v);
  return Number.isSafeInteger(n) ? n : null;
};
const asFiniteNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

// ---------- 用户端鉴权 ----------
// 在 JWT 校验基础上二次查库：
// 1. 被禁用/删除的用户立即掉权（不必等 token 过期）
// 2. token 版本号不匹配（密码已被修改/重置）→ 旧 token 立即失效
function requireAuth(req, res, next) {
  requireAuthBase(req, res, () => {
    const row = db
      .prepare("SELECT id, email, role, status, token_version FROM users WHERE id = ?")
      .get(req.user.id);
    if (!row) return res.status(401).json({ error: "用户不存在" });
    if (row.status !== "active") {
      return res.status(403).json({ error: "账号已被禁用" });
    }
    if ((req.user.ver ?? 0) !== (row.token_version ?? 0)) {
      return res.status(401).json({ error: "密码已变更，请重新登录" });
    }
    req.user.email = row.email;
    req.user.role = row.role;
    next();
  });
}

// ---------- 工具函数 ----------

// 邮箱统一小写规范化：防止 "Foo@a.com" / "foo@a.com" 注册出两个账号
// （大小写变体刷新手券、刷邀请关系等）
const normEmail = (e) => String(e || "").trim().toLowerCase();

// 将数据库 plan 行映射为前端友好的对象
function mapPlan(r) {
  return {
    id: r.id,
    name: r.name,
    price: r.price,
    period: r.period,
    durationDays: r.duration_days ?? 30,
    desc: r.desc,
    features: JSON.parse(r.features),
    featured: !!r.featured,
    badge: r.badge,
    active: !!r.active,
  };
}

// ---------- 审计日志 ----------

/**
 * 记录一条操作日志（尽力而为，失败不影响主流程）。
 * @param {object} req        Express 请求（取 IP；已登录时取 req.user）
 * @param {string} action     动作标识，如 user.register / admin.user.update
 * @param {string} target     操作对象描述
 * @param {object} detail     附加信息（会序列化为 JSON）
 * @param {string} actorEmail 匿名场景下的操作者邮箱（如注册/登录的邮箱）
 */
function logAudit(req, action, target = "", detail = null, actorEmail = null) {
  try {
    const ip = clientIp(req);
    db.prepare(
      `INSERT INTO audit_logs (actor_id, actor_email, action, target, detail, ip)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      req.user?.id ?? null,
      req.user?.email ?? actorEmail ?? null,
      action,
      String(target).slice(0, 200),
      detail ? JSON.stringify(detail).slice(0, 2000) : null,
      String(ip).slice(0, 64)
    );
  } catch (e) {
    console.error("[audit] 写入失败:", e.message);
  }
}

// ---------- 管理员鉴权中间件 ----------
function requireAdmin(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) return res.status(401).json({ error: "未登录" });

  const payload = verifyToken(token);
  if (!payload) return res.status(401).json({ error: "登录已过期，请重新登录" });

  // 从数据库读取实时角色与状态（防止角色变更后 JWT 仍生效）
  const user = db
    .prepare("SELECT id, email, role, status, token_version FROM users WHERE id = ?")
    .get(payload.id);

  if (!user) return res.status(401).json({ error: "用户不存在" });
  if (user.status !== "active") return res.status(403).json({ error: "账号已被禁用" });
  if (user.role !== "admin") return res.status(403).json({ error: "需要管理员权限" });
  if ((payload.ver ?? 0) !== (user.token_version ?? 0)) {
    return res.status(401).json({ error: "密码已变更，请重新登录" });
  }

  req.user = user;
  next();
}

// ---------- 健康检查 ----------
app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "jingling-server", time: new Date().toISOString() });
});

// ========== 认证 ==========

// 注册
// ---------- 邮箱验证码 ----------

const CODE_TTL_MS = 10 * 60 * 1000; // 10 分钟
const CODE_COOLDOWN_MS = 60 * 1000; // 同一邮箱 60 秒内不可重发
const EMAIL_CODE_REQUIRED = process.env.EMAIL_CODE_DISABLED !== "1"; // 可用环境变量关闭

// ★ 安全开关：「开发模式验证码回显」仅在【未配置 SMTP 且非生产环境】时开启。
//   否则生产环境一旦漏配 SMTP，攻击者可通过接口直接拿到任意账号的重置验证码。
const DEV_CODE_ALLOWED = !smtpEnabled && process.env.NODE_ENV !== "production";

// 发送注册验证码
app.post(
  "/api/auth/send-code",
  rateLimit(15 * 60_000, 15, "sendcode"),
  async (req, res) => {
  const { email: rawEmail } = req.body || {};
  const email = normEmail(rawEmail);
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "请输入有效的邮箱地址" });
  }

  // 冷却检查
  const recent = db
    .prepare(
      "SELECT created_at FROM email_codes WHERE email = ? AND purpose = 'register' ORDER BY id DESC LIMIT 1"
    )
    .get(email);
  if (
    recent &&
    Date.now() - new Date(recent.created_at.replace(" ", "T") + "Z").getTime() <
      CODE_COOLDOWN_MS
  ) {
    return res.status(429).json({ error: "发送太频繁，请 60 秒后再试" });
  }

  const code = String(crypto.randomInt(100000, 1000000)); // 6 位数字
  const expiresAt = new Date(Date.now() + CODE_TTL_MS)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");

  db.prepare(
    "INSERT INTO email_codes (email, code, purpose, expires_at) VALUES (?, ?, 'register', ?)"
  ).run(email, code, expiresAt);

  // 尝试真实发信；未配置 SMTP 时进入开发模式（验证码随响应返回）
  let sent = false;
  try {
    sent = await sendVerifyCodeEmail(email, code);
  } catch (e) {
    console.error("[mail] 发送失败:", e.message);
  }

  logAudit(req, "auth.send_code", email, { sent });

  res.json({
    ok: true,
    message: sent ? "验证码已发送至邮箱" : "验证码已生成（开发模式）",
    // 仅开发模式回显验证码；生产环境此字段恒为空
    devCode: sent || !DEV_CODE_ALLOWED ? undefined : code,
  });
  }
);

// 校验验证码（消费型：验证通过即作废；连续错误 5 次自动作废，防爆破）
const CODE_MAX_ATTEMPTS = 5;
function consumeEmailCode(email, code, purpose = "register") {
  const row = db
    .prepare(
      `SELECT * FROM email_codes
       WHERE email = ? AND purpose = ? AND consumed = 0
       ORDER BY id DESC LIMIT 1`
    )
    .get(email, purpose);

  if (!row) return { ok: false, error: "请先获取验证码" };

  if (row.code !== String(code || "").trim()) {
    // 错误尝试计数；达到上限直接作废该验证码
    const attempts = (row.attempts ?? 0) + 1;
    if (attempts >= CODE_MAX_ATTEMPTS) {
      db.prepare("UPDATE email_codes SET consumed = 1, attempts = ? WHERE id = ?").run(
        attempts,
        row.id
      );
      return { ok: false, error: "错误次数过多，验证码已失效，请重新获取" };
    }
    db.prepare("UPDATE email_codes SET attempts = ? WHERE id = ?").run(attempts, row.id);
    return { ok: false, error: "验证码错误" };
  }

  const expires = new Date(row.expires_at.replace(" ", "T") + "Z").getTime();
  if (Date.now() > expires) {
    return { ok: false, error: "验证码已过期，请重新获取" };
  }

  db.prepare("UPDATE email_codes SET consumed = 1 WHERE id = ?").run(row.id);
  return { ok: true };
}

app.post(
  "/api/auth/register",
  rateLimit(60 * 60_000, 30, "register"),
  (req, res) => {
  const { email: rawEmail, password, ref, code } = req.body || {};
  const email = normEmail(rawEmail);

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "请输入有效的邮箱地址" });
  }
  // typeof 拦截：数字/对象没有 .length 或 length 为 undefined，会绕过长度校验进入 scrypt 导致崩溃
  if (typeof password !== "string" || password.length < 6 || password.length > 128) {
    return res.status(400).json({ error: "密码需为 6-128 位" });
  }

  // 验证码校验（可用 EMAIL_CODE_DISABLED=1 关闭）
  if (EMAIL_CODE_REQUIRED) {
    const check = consumeEmailCode(email, code);
    if (!check.ok) return res.status(400).json({ error: check.error });
  }

  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (existing) {
    // 计时均衡：已注册（快速返回 409）与新注册（含 scrypt 哈希，较慢）响应耗时一致，
    // 防止攻击者通过测量注册接口耗时枚举哪些邮箱已注册
    verifyPassword("timing-equalizer", DUMMY_HASH);
    return res.status(409).json({ error: "该邮箱已注册" });
  }

  // 邀请码（可选）：有效则记录邀请关系
  let referredBy = null;
  if (ref) {
    const referrer = db
      .prepare("SELECT id FROM users WHERE referral_code = ?")
      .get(String(ref).trim().toUpperCase());
    if (referrer) referredBy = referrer.id;
  }

  // 生成唯一邀请码
  let referralCode;
  do {
    referralCode = generateReferralCode();
  } while (db.prepare("SELECT 1 FROM users WHERE referral_code = ?").get(referralCode));

  const hash = hashPassword(password);
  const result = db
    .prepare(
      "INSERT INTO users (email, password_hash, referral_code, referred_by) VALUES (?, ?, ?, ?)"
    )
    .run(email, hash, referralCode, referredBy);

  const user = { id: Number(result.lastInsertRowid), email, role: "user" };
  const token = signToken(user);

  logAudit(req, "user.register", email, { referredBy }, email);

  res.status(201).json({
    token,
    user: { id: user.id, email: user.email, role: user.role },
  });
  }
);

// 登录
// 账号维度失败锁定由 limiter 存储层实现（内存/Redis 可切换，见 ratelimit.js）：
// 同一邮箱连续失败 10 次锁 15 分钟，防止代理池对单一账号无限撞库。
// 注：仅对「真实存在的账号」计数，避免攻击者用错误密码锁死任意输入来 DoS。

// 锁定存储故障时 fail-open（视为未锁定）：Redis 故障不应阻断正常登录
const safeLimiter = {
  locked: async (email) => {
    try {
      return await limiter.loginLocked(email);
    } catch {
      return false;
    }
  },
  fail: async (email) => {
    try {
      await limiter.loginFail(email);
    } catch {
      /* ignore */
    }
  },
  reset: async (email) => {
    try {
      await limiter.loginReset(email);
    } catch {
      /* ignore */
    }
  },
};

app.post(
  "/api/auth/login",
  rateLimit(15 * 60_000, 30, "login"),
  async (req, res) => {
  const { email, password } = req.body || {};

  if (!email || !password) {
    return res.status(400).json({ error: "请输入邮箱和密码" });
  }
  if (typeof password !== "string" || password.length > 128) {
    return res.status(400).json({ error: "密码长度不合法" });
  }

  const emailKey = normEmail(email);
  if (await safeLimiter.locked(emailKey)) {
    logAudit(req, "auth.login_locked", emailKey, null, emailKey);
    return res
      .status(429)
      .json({ error: "该账号失败次数过多，已被临时锁定，请 15 分钟后再试" });
  }

  const q = "SELECT id, email, password_hash, role, status, token_version FROM users WHERE email = ?";
  let row = db.prepare(q).get(emailKey);
  if (!row && String(email) !== emailKey) {
    row = db.prepare(q).get(String(email)); // 兼容规范化之前注册的历史大小写数据
  }

  if (!row) {
    // 计时均衡：用户不存在时也执行一次等价的 scrypt 校验，
    // 防止通过响应时间差枚举已注册邮箱
    verifyPassword(String(password), DUMMY_HASH);
    logAudit(req, "auth.login_failed", email, null, email);
    return res.status(401).json({ error: "邮箱或密码错误" });
  }
  if (!verifyPassword(password, row.password_hash)) {
    await safeLimiter.fail(emailKey);
    logAudit(req, "auth.login_failed", email, null, email);
    return res.status(401).json({ error: "邮箱或密码错误" });
  }
  if (row.status !== "active") {
    return res.status(403).json({ error: "账号已被禁用，请联系客服" });
  }

  await safeLimiter.reset(emailKey); // 登录成功，清零失败计数

  const user = { id: row.id, email: row.email, role: row.role, tokenVersion: row.token_version ?? 0 };
  const token = signToken(user);

  logAudit(req, "auth.login", email, null, email);

  res.json({ token, user: { id: user.id, email: user.email, role: user.role } });
  }
);

// 修改密码（需登录）
app.post("/api/auth/change-password", requireAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};

  if (typeof newPassword !== "string" || newPassword.length < 6 || newPassword.length > 128) {
    return res.status(400).json({ error: "新密码需为 6-128 位" });
  }

  const row = db
    .prepare("SELECT password_hash FROM users WHERE id = ?")
    .get(req.user.id);
  if (!row || !verifyPassword(String(currentPassword || ""), row.password_hash)) {
    return res.status(400).json({ error: "当前密码错误" });
  }

  // token_version +1：所有已签发的旧 JWT（含被盗用的）立即失效
  db.prepare(
    "UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?"
  ).run(hashPassword(newPassword), req.user.id);

  logAudit(req, "auth.change_password");
  res.json({ ok: true, message: "密码已修改，请重新登录" });
});

// 忘记密码：发送重置验证码（防枚举：无论邮箱是否存在都返回成功）
app.post(
  "/api/auth/forgot-code",
  rateLimit(15 * 60_000, 10, "forgotcode"),
  async (req, res) => {
    const email = normEmail(req.body?.email);
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: "请输入有效的邮箱地址" });
    }

    const user = db.prepare("SELECT id FROM users WHERE email = ?").get(email);

    let devCode;
    if (user) {
      const code = String(crypto.randomInt(100000, 1000000));
      const expiresAt = new Date(Date.now() + CODE_TTL_MS)
        .toISOString()
        .slice(0, 19)
        .replace("T", " ");
      db.prepare(
        "INSERT INTO email_codes (email, code, purpose, expires_at) VALUES (?, ?, 'reset', ?)"
      ).run(email, code, expiresAt);

      try {
        await sendVerifyCodeEmail(email, code);
      } catch (e) {
        console.error("[mail] 发送失败:", e.message);
      }
      if (DEV_CODE_ALLOWED) devCode = code; // 仅开发模式回显
      logAudit(req, "auth.forgot_code", email, null, email);
    } else {
      // 计时混淆：邮箱不存在时也施加随机延迟，模糊「存在 vs 不存在」的响应时间差异
      await new Promise((r) => setTimeout(r, 150 + Math.random() * 300));
    }

    res.json({
      ok: true,
      message: "若该邮箱已注册，重置验证码已发送",
      devCode,
    });
  }
);

// 重置密码（验证码 + 新密码）
app.post(
  "/api/auth/reset-password",
  rateLimit(15 * 60_000, 30, "resetpw"),
  (req, res) => {
    const { code, newPassword } = req.body || {};
    const email = normEmail(req.body?.email);

    if (typeof newPassword !== "string" || newPassword.length < 6 || newPassword.length > 128) {
      return res.status(400).json({ error: "新密码需为 6-128 位" });
    }

    const check = consumeEmailCode(email, code, "reset");
    if (!check.ok) return res.status(400).json({ error: check.error });

    const row = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
    if (!row) return res.status(400).json({ error: "重置失败，请重新操作" });

    // token_version +1：重置密码后所有旧 token（可能正被攻击者持有）全部失效
    db.prepare(
      "UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?"
    ).run(hashPassword(newPassword), row.id);

    logAudit(req, "auth.reset_password", email, null, email);
    res.json({ ok: true, message: "密码已重置，请登录" });
  }
);

// 当前用户信息
app.get("/api/auth/me", requireAuth, (req, res) => {
  const row = db
    .prepare("SELECT id, email, role, status, referral_code, created_at FROM users WHERE id = ?")
    .get(req.user.id);

  if (!row) return res.status(404).json({ error: "用户不存在" });
  if (row.status !== "active") {
    return res.status(403).json({ error: "账号已被禁用" });
  }

  res.json({
    user: {
      id: row.id,
      email: row.email,
      role: row.role,
      status: row.status,
      referralCode: row.referral_code,
      createdAt: row.created_at,
    },
  });
});

// ========== 套餐 ==========

// 套餐列表（公开）
app.get("/api/plans", (_req, res) => {
  const rows = db
    .prepare("SELECT * FROM plans WHERE active = 1 ORDER BY id")
    .all();

  res.json({ plans: rows.map(mapPlan) });
});

// 站点设置（公开）
app.get("/api/settings", (_req, res) => {
  const rows = db.prepare("SELECT key, value FROM settings").all();
  const settings = {};
  rows.forEach((r) => (settings[r.key] = r.value));
  res.json({ settings });
});

// 官网首页内容（公开，后台可编辑）
app.get("/api/content/home", (_req, res) => {
  res.json({ content: getHomeContent() });
});

// ========== 订单 ==========

// 优惠券试算（需登录，供下单前实时显示抵扣）
app.post(
  "/api/coupons/check",
  requireAuth,
  rateLimit(15 * 60_000, 30, "couponcheck"),
  (req, res) => {
  const { code, planId: rawPlanId } = req.body || {};
  const planId = asInt(rawPlanId);
  if (planId == null) return res.status(400).json({ error: "套餐参数无效" });
  const plan = db.prepare("SELECT * FROM plans WHERE id = ? AND active = 1").get(planId);
  if (!plan) return res.status(404).json({ error: "套餐不存在" });

  const result = checkCoupon(code, plan.price);
  if (!result.ok) return res.status(400).json({ error: result.error });

  res.json({
    ok: true,
    code: result.coupon.code,
    discount: result.discount,
    finalAmount: Math.round((plan.price - result.discount) * 100) / 100,
  });
  }
);

// 创建订单（需登录，可选优惠券）
app.post(
  "/api/orders",
  requireAuth,
  rateLimit(60 * 60_000, 60, "ordercreate"),
  (req, res) => {
  const { planId: rawPlanId, couponCode } = req.body || {};
  const planId = asInt(rawPlanId);
  if (planId == null) {
    return res.status(400).json({ error: "套餐参数无效" });
  }

  const plan = db.prepare("SELECT * FROM plans WHERE id = ? AND active = 1").get(planId);
  if (!plan) {
    return res.status(404).json({ error: "套餐不存在" });
  }

  // 优惠券（可选）
  let discount = 0;
  let usedCode = null;
  if (couponCode && String(couponCode).trim()) {
    const result = checkCoupon(couponCode, plan.price);
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    discount = result.discount;
    usedCode = result.coupon.code;
  }

  const amount = Math.round((plan.price - discount) * 100) / 100;

  const result = db
    .prepare(
      `INSERT INTO orders (user_id, plan_id, amount, discount_amount, coupon_code, status)
       VALUES (?, ?, ?, ?, ?, 'pending')`
    )
    .run(req.user.id, plan.id, amount, discount, usedCode);

  res.status(201).json({
    order: {
      id: Number(result.lastInsertRowid),
      planId: plan.id,
      planName: plan.name,
      price: plan.price,
      discount,
      amount,
      couponCode: usedCode,
      status: "pending",
    },
  });

  logAudit(req, "order.create", `#${Number(result.lastInsertRowid)}`, {
    planId: plan.id,
    amount,
    couponCode: usedCode,
  });
  }
);

// 我的订单（需登录）
app.get("/api/orders/mine", requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT o.id, o.amount, o.discount_amount, o.coupon_code, o.status, o.created_at, o.paid_at, o.expires_at,
              p.name AS plan_name, p.period AS plan_period
       FROM orders o
       JOIN plans p ON p.id = o.plan_id
       WHERE o.user_id = ?
       ORDER BY o.id DESC`
    )
    .all(req.user.id);

  res.json({
    orders: rows.map((r) => ({
      id: r.id,
      planName: r.plan_name,
      period: r.plan_period,
      amount: r.amount,
      discountAmount: r.discount_amount,
      couponCode: r.coupon_code,
      status: r.status,
      createdAt: r.created_at,
      paidAt: r.paid_at,
      expiresAt: r.expires_at,
    })),
  });
});

// 支付订单（模拟支付 —— 接入真实支付时替换此路由逻辑）
app.post("/api/orders/:id/pay", requireAuth, (req, res) => {
  const orderId = Number(req.params.id);

  const order = db
    .prepare("SELECT * FROM orders WHERE id = ? AND user_id = ?")
    .get(orderId, req.user.id);

  if (!order) {
    return res.status(404).json({ error: "订单不存在" });
  }
  if (order.status === "paid") {
    return res.status(400).json({ error: "订单已支付" });
  }
  if (order.status !== "pending") {
    return res.status(400).json({ error: "订单状态不允许支付" });
  }

  // ====== 模拟支付成功 ======
  // 接入真实支付（支付宝/微信/Stripe）时：
  // 1. 在此创建支付单并返回支付参数给前端
  // 2. 通过支付平台回调（webhook）确认到账后，再执行下面的更新
  db.exec("BEGIN");
  try {
    // 订阅到期时间：若当前仍有未到期订阅，则在其基础上顺延（叠加续费）
    const plan = db
      .prepare("SELECT duration_days FROM plans WHERE id = ?")
      .get(order.plan_id);
    const days = plan?.duration_days ?? 30;

    const currentActive = db
      .prepare(
        `SELECT MAX(expires_at) AS m FROM orders
         WHERE user_id = ? AND status = 'paid' AND expires_at > datetime('now')`
      )
      .get(order.user_id);

    const baseDate = currentActive?.m
      ? new Date(currentActive.m.replace(" ", "T") + "Z")
      : new Date();
    const expiresAt = new Date(baseDate.getTime() + days * 86_400_000)
      .toISOString()
      .slice(0, 19)
      .replace("T", " ");

    db.prepare(
      "UPDATE orders SET status = 'paid', paid_at = datetime('now'), expires_at = ? WHERE id = ?"
    ).run(expiresAt, orderId);

    // 优惠券名额原子占用：支付时重新校验（防「下单后券停用/次数用完」仍享折扣）
    if (order.coupon_code) {
      const consumed = consumeCouponUse(order.coupon_code);
      if (!consumed) {
        db.exec("ROLLBACK");
        logAudit(req, "order.pay_rejected_coupon", `#${orderId}`, {
          coupon: order.coupon_code,
        });
        return res
          .status(400)
          .json({ error: "优惠券已失效或次数已用完，订单无法以该优惠支付，请联系客服" });
      }
    }

    // 邀请返佣：实付金额 × 比例，记入邀请人佣金（每单仅一次）
    const buyer = db
      .prepare("SELECT referred_by FROM users WHERE id = ?")
      .get(order.user_id);
    if (buyer && buyer.referred_by) {
      const exists = db
        .prepare("SELECT 1 FROM commissions WHERE order_id = ?")
        .get(orderId);
      if (!exists) {
        const commission = calcCommission(order.amount);
        if (commission > 0) {
          db.prepare(
            `INSERT INTO commissions (referrer_id, referee_id, order_id, amount, reason)
             VALUES (?, ?, ?, ?, 'order')`
          ).run(buyer.referred_by, order.user_id, orderId, commission);
        }
      }
    }

    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }

  logAudit(req, "order.pay", `#${orderId}`, { amount: order.amount, coupon: order.coupon_code });

  res.json({
    ok: true,
    message: "支付成功（模拟）",
    order: { id: orderId, status: "paid" },
  });
});

// 取消订单（需登录）
app.post("/api/orders/:id/cancel", requireAuth, (req, res) => {
  const orderId = Number(req.params.id);

  const order = db
    .prepare("SELECT * FROM orders WHERE id = ? AND user_id = ?")
    .get(orderId, req.user.id);

  if (!order) return res.status(404).json({ error: "订单不存在" });
  if (order.status !== "pending") {
    return res.status(400).json({ error: "只能取消待支付订单" });
  }

  db.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ?").run(orderId);
  logAudit(req, "order.cancel", `#${orderId}`);
  res.json({ ok: true, order: { id: orderId, status: "cancelled" } });
});

// ========== 管理员：仪表盘 ==========

app.get("/api/admin/stats", requireAdmin, (_req, res) => {
  const userCount = db.prepare("SELECT COUNT(*) AS c FROM users").get().c;
  const orderCount = db.prepare("SELECT COUNT(*) AS c FROM orders").get().c;
  const revenue = db
    .prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM orders WHERE status = 'paid'")
    .get().s;
  const paidCount = db.prepare("SELECT COUNT(*) AS c FROM orders WHERE status = 'paid'").get().c;
  const pendingCount = db
    .prepare("SELECT COUNT(*) AS c FROM orders WHERE status = 'pending'")
    .get().c;
  const newUsers = db
    .prepare("SELECT COUNT(*) AS c FROM users WHERE created_at >= datetime('now', '-7 days')")
    .get().c;
  const openTickets = db
    .prepare("SELECT COUNT(*) AS c FROM tickets WHERE status = 'open'")
    .get().c;

  const recentOrders = db
    .prepare(
      `SELECT o.id, o.amount, o.status, o.created_at, u.email, p.name AS plan_name
       FROM orders o
       JOIN users u ON u.id = o.user_id
       JOIN plans p ON p.id = o.plan_id
       ORDER BY o.id DESC LIMIT 8`
    )
    .all();

  res.json({
    stats: { userCount, orderCount, revenue, paidCount, pendingCount, newUsers, openTickets },
    recentOrders,
  });
});

// ========== 管理员：用户管理 ==========

app.get("/api/admin/users", requireAdmin, (req, res) => {
  const search = String(req.query.search || "").trim();
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const offset = (page - 1) * limit;

  const params = [];
  let where = "";
  if (search) {
    where = "WHERE u.email LIKE ?";
    params.push(`%${search}%`);
  }

  const total = db
    .prepare(`SELECT COUNT(*) AS c FROM users u ${where}`)
    .get(...params).c;

  const rows = db
    .prepare(
      `SELECT u.id, u.email, u.role, u.status, u.created_at,
              COUNT(o.id) AS order_count,
              COALESCE(SUM(CASE WHEN o.status = 'paid' THEN o.amount END), 0) AS total_spent
       FROM users u
       LEFT JOIN orders o ON o.user_id = u.id
       ${where}
       GROUP BY u.id
       ORDER BY u.id DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  res.json({ users: rows, total, page, limit });
});

app.patch("/api/admin/users/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const { role, status } = req.body || {};

  const user = db.prepare("SELECT id FROM users WHERE id = ?").get(id);
  if (!user) return res.status(404).json({ error: "用户不存在" });

  // 防止管理员误操作把自己降级/禁用
  if (id === req.user.id) {
    return res.status(400).json({ error: "不能修改自己的角色或状态" });
  }

  const updates = [];
  const params = [];
  if (role !== undefined) {
    if (!["user", "admin"].includes(role)) return res.status(400).json({ error: "无效角色" });
    updates.push("role = ?");
    params.push(role);
  }
  if (status !== undefined) {
    if (!["active", "disabled"].includes(status)) return res.status(400).json({ error: "无效状态" });
    updates.push("status = ?");
    params.push(status);
  }
  if (!updates.length) return res.status(400).json({ error: "没有可更新的字段" });

  params.push(id);
  db.prepare(`UPDATE users SET ${updates.join(", ")} WHERE id = ?`).run(...params);
  logAudit(req, "admin.user.update", `user#${id}`, { role, status });
  res.json({ ok: true });
});

// ========== 管理员：订单管理 ==========

app.get("/api/admin/orders", requireAdmin, (req, res) => {
  const status = String(req.query.status || "").trim();
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const offset = (page - 1) * limit;

  const params = [];
  let where = "";
  if (status && ["pending", "paid", "cancelled", "refunded"].includes(status)) {
    where = "WHERE o.status = ?";
    params.push(status);
  }

  const total = db.prepare(`SELECT COUNT(*) AS c FROM orders o ${where}`).get(...params).c;

  const rows = db
    .prepare(
      `SELECT o.id, o.amount, o.status, o.created_at, o.paid_at,
              u.email, p.name AS plan_name
       FROM orders o
       JOIN users u ON u.id = o.user_id
       JOIN plans p ON p.id = o.plan_id
       ${where}
       ORDER BY o.id DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  res.json({ orders: rows, total, page, limit });
});

app.patch("/api/admin/orders/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body || {};

  if (!["pending", "paid", "cancelled", "refunded"].includes(status)) {
    return res.status(400).json({ error: "无效状态" });
  }

  const order = db.prepare("SELECT id FROM orders WHERE id = ?").get(id);
  if (!order) return res.status(404).json({ error: "订单不存在" });

  if (status === "paid") {
    db.prepare(
      "UPDATE orders SET status = 'paid', paid_at = COALESCE(paid_at, datetime('now')) WHERE id = ?"
    ).run(id);
  } else {
    db.prepare("UPDATE orders SET status = ? WHERE id = ?").run(status, id);
  }

  logAudit(req, "admin.order.update", `order#${id}`, { status });
  res.json({ ok: true });
});

// ========== 管理员：套餐管理 ==========

app.get("/api/admin/plans", requireAdmin, (_req, res) => {
  const rows = db.prepare("SELECT * FROM plans ORDER BY id").all();
  res.json({ plans: rows.map(mapPlan) });
});

app.post("/api/admin/plans", requireAdmin, (req, res) => {
  const { name, price, period, durationDays, desc, features, featured, badge } = req.body || {};

  const priceNum = asFiniteNum(price);
  if (!asStr(name).trim() || priceNum == null) {
    return res.status(400).json({ error: "请填写套餐名称和有效价格" });
  }

  const result = db
    .prepare(
      `INSERT INTO plans (name, price, period, duration_days, desc, features, featured, badge, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
    )
    .run(
      asStr(name).trim(),
      priceNum,
      asStr(period).trim() || "/ 每月",
      Math.max(1, parseInt(durationDays, 10) || 30),
      asStr(desc),
      JSON.stringify(Array.isArray(features) ? features : []),
      featured ? 1 : 0,
      asStr(badge)
    );

  logAudit(req, "admin.plan.create", asStr(name).trim(), { price: priceNum });
  res.status(201).json({ ok: true, id: Number(result.lastInsertRowid) });
});

app.put("/api/admin/plans/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const plan = db.prepare("SELECT id FROM plans WHERE id = ?").get(id);
  if (!plan) return res.status(404).json({ error: "套餐不存在" });

  const { name, price, period, durationDays, desc, features, featured, badge, active } = req.body || {};

  // 类型加固：name/price 必填且合法；其余字段统一转换，杜绝对象/undefined 进入 SQL
  const priceNum = asFiniteNum(price);
  const nameClean = asStr(name).trim();
  if (!nameClean || priceNum == null) {
    return res.status(400).json({ error: "请填写套餐名称和有效价格" });
  }

  db.prepare(
    `UPDATE plans SET name = ?, price = ?, period = ?, duration_days = ?, desc = ?, features = ?, featured = ?, badge = ?, active = ?
     WHERE id = ?`
  ).run(
    nameClean,
    priceNum,
    asStr(period).trim() || "/ 每月",
    Math.max(1, parseInt(durationDays, 10) || 30),
    asStr(desc),
    JSON.stringify(Array.isArray(features) ? features : []),
    featured ? 1 : 0,
    asStr(badge),
    active === false ? 0 : 1,
    id
  );

  logAudit(req, "admin.plan.update", `plan#${id}`, { name: nameClean });
  res.json({ ok: true });
});

// 下架套餐（软删除，保留历史订单引用）
app.delete("/api/admin/plans/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const plan = db.prepare("SELECT id FROM plans WHERE id = ?").get(id);
  if (!plan) return res.status(404).json({ error: "套餐不存在" });

  db.prepare("UPDATE plans SET active = 0 WHERE id = ?").run(id);
  logAudit(req, "admin.plan.delete", `plan#${id}`);
  res.json({ ok: true });
});

// ========== 管理员：站点设置 ==========

const SETTINGS_KEYS = ["site_name", "site_name_en", "support_email", "notice"];

app.get("/api/admin/settings", requireAdmin, (_req, res) => {
  const rows = db.prepare("SELECT key, value FROM settings").all();
  const settings = {};
  rows.forEach((r) => (settings[r.key] = r.value));
  res.json({ settings });
});

app.put("/api/admin/settings", requireAdmin, (req, res) => {
  const { settings } = req.body || {};
  if (!settings || typeof settings !== "object") {
    return res.status(400).json({ error: "无效数据" });
  }

  const upsert = db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  );

  let updated = 0;
  for (const [key, value] of Object.entries(settings)) {
    if (SETTINGS_KEYS.includes(key)) {
      const v = String(value);
      if (v.length > 2000) {
        return res.status(400).json({ error: `设置项 ${key} 内容过长（上限 2000 字符）` });
      }
      upsert.run(key, v);
      updated++;
    }
  }

  logAudit(req, "admin.settings.update", "", { keys: Object.keys(settings) });
  res.json({ ok: true, updated });
});

// ========== 管理员：官网内容管理 ==========

app.get("/api/admin/content/home", requireAdmin, (_req, res) => {
  res.json({ content: getHomeContent() });
});

app.put("/api/admin/content/home", requireAdmin, (req, res) => {
  const { content } = req.body || {};
  if (!content || typeof content !== "object") {
    return res.status(400).json({ error: "无效数据" });
  }
  const saved = setHomeContent(content);
  logAudit(req, "admin.content.update", "home");
  res.json({ ok: true, content: saved });
});

// ========== 邀请返佣（用户端） ==========

app.get("/api/referrals/mine", requireAuth, (req, res) => {
  const me = db
    .prepare("SELECT referral_code FROM users WHERE id = ?")
    .get(req.user.id);

  const invitedCount = db
    .prepare("SELECT COUNT(*) AS c FROM users WHERE referred_by = ?")
    .get(req.user.id).c;

  const totalCommission = db
    .prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM commissions WHERE referrer_id = ?")
    .get(req.user.id).s;

  const commissions = db
    .prepare(
      `SELECT c.id, c.amount, c.reason, c.created_at, u.email AS referee_email
       FROM commissions c
       JOIN users u ON u.id = c.referee_id
       WHERE c.referrer_id = ?
       ORDER BY c.id DESC
       LIMIT 50`
    )
    .all(req.user.id);

  res.json({
    referralCode: me?.referral_code || "",
    invitedCount,
    totalCommission,
    rate: REFERRAL_RATE,
    commissions: commissions.map((c) => ({
      id: c.id,
      amount: c.amount,
      reason: c.reason,
      refereeEmail: c.referee_email,
      createdAt: c.created_at,
    })),
  });
});

// ========== 管理员：优惠券管理 ==========

app.get("/api/admin/coupons", requireAdmin, (_req, res) => {
  const rows = db.prepare("SELECT * FROM coupons ORDER BY id DESC").all();
  res.json({
    coupons: rows.map((r) => ({
      id: r.id,
      code: r.code,
      kind: r.kind,
      value: r.value,
      minAmount: r.min_amount,
      maxUses: r.max_uses,
      usedCount: r.used_count,
      expiresAt: r.expires_at,
      active: !!r.active,
      createdAt: r.created_at,
    })),
  });
});

app.post("/api/admin/coupons", requireAdmin, (req, res) => {
  const { code, kind, value, minAmount, maxUses, expiresAt } = req.body || {};

  const cleanCode = String(code || "").trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,32}$/.test(cleanCode)) {
    return res.status(400).json({ error: "券码需为 3-32 位字母/数字/_-（自动转大写）" });
  }
  if (!["fixed", "percent"].includes(kind)) {
    return res.status(400).json({ error: "类型须为 fixed（立减）或 percent（折扣）" });
  }
  const numValue = Number(value);
  if (isNaN(numValue) || numValue <= 0) {
    return res.status(400).json({ error: "面值须为正数" });
  }
  if (kind === "percent" && numValue > 100) {
    return res.status(400).json({ error: "折扣百分比不能超过 100" });
  }

  const exists = db.prepare("SELECT 1 FROM coupons WHERE code = ?").get(cleanCode);
  if (exists) return res.status(409).json({ error: "券码已存在" });

  const result = db
    .prepare(
      `INSERT INTO coupons (code, kind, value, min_amount, max_uses, expires_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      cleanCode,
      kind,
      numValue,
      Number(minAmount) || 0,
      Math.max(0, parseInt(maxUses, 10) || 0),
      typeof expiresAt === "string" && expiresAt.trim() ? expiresAt.trim() : null
    );

  logAudit(req, "admin.coupon.create", cleanCode, { kind, value: numValue });
  res.status(201).json({ ok: true, id: Number(result.lastInsertRowid) });
});

app.put("/api/admin/coupons/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const coupon = db.prepare("SELECT * FROM coupons WHERE id = ?").get(id);
  if (!coupon) return res.status(404).json({ error: "优惠券不存在" });

  const { kind, value, minAmount, maxUses, expiresAt, active } = req.body || {};

  const updates = [];
  const params = [];
  if (kind !== undefined) {
    if (!["fixed", "percent"].includes(kind)) return res.status(400).json({ error: "无效类型" });
    updates.push("kind = ?");
    params.push(kind);
  }
  if (value !== undefined) {
    const numValue = Number(value);
    if (isNaN(numValue) || numValue <= 0) return res.status(400).json({ error: "面值须为正数" });
    if (kind === "percent" && numValue > 100) {
      return res.status(400).json({ error: "折扣百分比不能超过 100" });
    }
    updates.push("value = ?");
    params.push(numValue);
  }
  if (minAmount !== undefined) {
    updates.push("min_amount = ?");
    params.push(Number(minAmount) || 0);
  }
  if (maxUses !== undefined) {
    updates.push("max_uses = ?");
    params.push(Math.max(0, parseInt(maxUses, 10) || 0));
  }
  if (expiresAt !== undefined) {
    updates.push("expires_at = ?");
    // 类型加固：仅接受非空字符串，其余值（对象/数字等）一律视为「永久」
    params.push(typeof expiresAt === "string" && expiresAt.trim() ? expiresAt.trim() : null);
  }
  if (active !== undefined) {
    updates.push("active = ?");
    params.push(active ? 1 : 0);
  }
  if (!updates.length) return res.status(400).json({ error: "没有可更新的字段" });

  params.push(id);
  db.prepare(`UPDATE coupons SET ${updates.join(", ")} WHERE id = ?`).run(...params);
  logAudit(req, "admin.coupon.update", `coupon#${id}`, req.body || {});
  res.json({ ok: true });
});

app.delete("/api/admin/coupons/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const coupon = db.prepare("SELECT * FROM coupons WHERE id = ?").get(id);
  if (!coupon) return res.status(404).json({ error: "优惠券不存在" });

  // 软删除：停用（保留历史订单引用）
  db.prepare("UPDATE coupons SET active = 0 WHERE id = ?").run(id);
  logAudit(req, "admin.coupon.delete", `coupon#${id}`);
  res.json({ ok: true });
});

// ========== 管理员：返佣记录 ==========

app.get("/api/admin/commissions", requireAdmin, (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const offset = (page - 1) * limit;

  const total = db.prepare("SELECT COUNT(*) AS c FROM commissions").get().c;
  const totalAmount = db
    .prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM commissions")
    .get().s;

  const rows = db
    .prepare(
      `SELECT c.id, c.amount, c.reason, c.created_at,
              ru.email AS referrer_email, rd.email AS referee_email
       FROM commissions c
       JOIN users ru ON ru.id = c.referrer_id
       JOIN users rd ON rd.id = c.referee_id
       ORDER BY c.id DESC
       LIMIT ? OFFSET ?`
    )
    .all(limit, offset);

  res.json({
    commissions: rows.map((r) => ({
      id: r.id,
      amount: r.amount,
      reason: r.reason,
      referrerEmail: r.referrer_email,
      refereeEmail: r.referee_email,
      createdAt: r.created_at,
    })),
    total,
    totalAmount,
    page,
    limit,
  });
});

// ========== 工单（用户端） ==========

app.get("/api/tickets", requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT t.id, t.subject, t.status, t.created_at, t.updated_at,
              (SELECT COUNT(*) FROM ticket_messages m WHERE m.ticket_id = t.id) AS message_count,
              (SELECT MAX(created_at) FROM ticket_messages m WHERE m.ticket_id = t.id) AS last_message_at
       FROM tickets t
       WHERE t.user_id = ?
       ORDER BY t.updated_at DESC`
    )
    .all(req.user.id);

  res.json({
    tickets: rows.map((r) => ({
      id: r.id,
      subject: r.subject,
      status: r.status,
      messageCount: r.message_count,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      lastMessageAt: r.last_message_at,
    })),
  });
});

app.post(
  "/api/tickets",
  requireAuth,
  rateLimit(60 * 60_000, 10, "ticketcreate"),
  (req, res) => {
  const { subject, body } = req.body || {};

  const cleanSubject = String(subject || "").trim().slice(0, 100);
  const cleanBody = String(body || "").trim().slice(0, 2000);
  if (!cleanSubject) return res.status(400).json({ error: "请填写工单标题" });
  if (!cleanBody) return res.status(400).json({ error: "请填写问题描述" });

  db.exec("BEGIN");
  try {
    const result = db
      .prepare("INSERT INTO tickets (user_id, subject) VALUES (?, ?)")
      .run(req.user.id, cleanSubject);
    const ticketId = Number(result.lastInsertRowid);

    db.prepare(
      "INSERT INTO ticket_messages (ticket_id, author_id, author_role, body) VALUES (?, ?, 'user', ?)"
    ).run(ticketId, req.user.id, cleanBody);

    db.exec("COMMIT");
    logAudit(req, "ticket.create", `#${ticketId}`, { subject: cleanSubject });
    res.status(201).json({ ok: true, id: ticketId });
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  }
);

app.get("/api/tickets/:id", requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const ticket = db
    .prepare("SELECT * FROM tickets WHERE id = ? AND user_id = ?")
    .get(id, req.user.id);
  if (!ticket) return res.status(404).json({ error: "工单不存在" });

  const messages = db
    .prepare(
      `SELECT m.id, m.body, m.author_role, m.created_at, u.email AS author_email
       FROM ticket_messages m
       JOIN users u ON u.id = m.author_id
       WHERE m.ticket_id = ?
       ORDER BY m.id`
    )
    .all(id);

  res.json({
    ticket: {
      id: ticket.id,
      subject: ticket.subject,
      status: ticket.status,
      createdAt: ticket.created_at,
      updatedAt: ticket.updated_at,
    },
    messages: messages.map((m) => ({
      id: m.id,
      body: m.body,
      authorRole: m.author_role,
      authorEmail: m.author_email,
      createdAt: m.created_at,
    })),
  });
});

app.post(
  "/api/tickets/:id/reply",
  requireAuth,
  rateLimit(60 * 60_000, 30, "ticketreply"),
  (req, res) => {
  const id = Number(req.params.id);
  const cleanBody = String((req.body || {}).body || "").trim().slice(0, 2000);
  if (!cleanBody) return res.status(400).json({ error: "请输入回复内容" });

  const ticket = db
    .prepare("SELECT * FROM tickets WHERE id = ? AND user_id = ?")
    .get(id, req.user.id);
  if (!ticket) return res.status(404).json({ error: "工单不存在" });
  if (ticket.status === "closed") {
    return res.status(400).json({ error: "工单已关闭，如需继续请新建工单" });
  }

  db.prepare(
    "INSERT INTO ticket_messages (ticket_id, author_id, author_role, body) VALUES (?, ?, 'user', ?)"
  ).run(id, req.user.id, cleanBody);
  db.prepare("UPDATE tickets SET updated_at = datetime('now') WHERE id = ?").run(id);

  res.json({ ok: true });
  }
);

// ========== 管理员：工单管理 ==========

app.get("/api/admin/tickets", requireAdmin, (req, res) => {
  const status = String(req.query.status || "").trim();
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const offset = (page - 1) * limit;

  const params = [];
  let where = "";
  if (["open", "closed"].includes(status)) {
    where = "WHERE t.status = ?";
    params.push(status);
  }

  const total = db.prepare(`SELECT COUNT(*) AS c FROM tickets t ${where}`).get(...params).c;

  const rows = db
    .prepare(
      `SELECT t.id, t.subject, t.status, t.created_at, t.updated_at, u.email,
              (SELECT COUNT(*) FROM ticket_messages m WHERE m.ticket_id = t.id) AS message_count
       FROM tickets t
       JOIN users u ON u.id = t.user_id
       ${where}
       ORDER BY t.updated_at DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  res.json({
    tickets: rows.map((r) => ({
      id: r.id,
      subject: r.subject,
      status: r.status,
      userEmail: r.email,
      messageCount: r.message_count,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
    total,
    page,
    limit,
  });
});

app.get("/api/admin/tickets/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const ticket = db
    .prepare(
      `SELECT t.*, u.email AS user_email
       FROM tickets t JOIN users u ON u.id = t.user_id
       WHERE t.id = ?`
    )
    .get(id);
  if (!ticket) return res.status(404).json({ error: "工单不存在" });

  const messages = db
    .prepare(
      `SELECT m.id, m.body, m.author_role, m.created_at, u.email AS author_email
       FROM ticket_messages m
       JOIN users u ON u.id = m.author_id
       WHERE m.ticket_id = ?
       ORDER BY m.id`
    )
    .all(id);

  res.json({
    ticket: {
      id: ticket.id,
      subject: ticket.subject,
      status: ticket.status,
      userEmail: ticket.user_email,
      createdAt: ticket.created_at,
      updatedAt: ticket.updated_at,
    },
    messages: messages.map((m) => ({
      id: m.id,
      body: m.body,
      authorRole: m.author_role,
      authorEmail: m.author_email,
      createdAt: m.created_at,
    })),
  });
});

app.post("/api/admin/tickets/:id/reply", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const cleanBody = String((req.body || {}).body || "").trim().slice(0, 4000);
  if (!cleanBody) return res.status(400).json({ error: "请输入回复内容" });

  const ticket = db.prepare("SELECT * FROM tickets WHERE id = ?").get(id);
  if (!ticket) return res.status(404).json({ error: "工单不存在" });

  db.prepare(
    "INSERT INTO ticket_messages (ticket_id, author_id, author_role, body) VALUES (?, ?, 'admin', ?)"
  ).run(id, req.user.id, cleanBody);
  db.prepare("UPDATE tickets SET updated_at = datetime('now') WHERE id = ?").run(id);

  logAudit(req, "admin.ticket.reply", `ticket#${id}`);
  res.json({ ok: true });
});

app.patch("/api/admin/tickets/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body || {};

  if (!["open", "closed"].includes(status)) {
    return res.status(400).json({ error: "无效状态" });
  }

  const ticket = db.prepare("SELECT * FROM tickets WHERE id = ?").get(id);
  if (!ticket) return res.status(404).json({ error: "工单不存在" });

  db.prepare(
    "UPDATE tickets SET status = ?, updated_at = datetime('now') WHERE id = ?"
  ).run(status, id);
  logAudit(req, "admin.ticket.status", `ticket#${id}`, { status });
  res.json({ ok: true });
});

// ========== 管理员：操作日志（审计） ==========

app.get("/api/admin/audit-logs", requireAdmin, (req, res) => {
  const action = String(req.query.action || "").trim();
  const search = String(req.query.search || "").trim();
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
  const offset = (page - 1) * limit;

  const conditions = [];
  const params = [];
  if (action) {
    conditions.push("action LIKE ?");
    params.push(`${action}%`);
  }
  if (search) {
    conditions.push("(actor_email LIKE ? OR target LIKE ?)");
    params.push(`%${search}%`, `%${search}%`);
  }
  const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";

  const total = db.prepare(`SELECT COUNT(*) AS c FROM audit_logs ${where}`).get(...params).c;

  const rows = db
    .prepare(
      `SELECT id, actor_id, actor_email, action, target, detail, ip, created_at
       FROM audit_logs
       ${where}
       ORDER BY id DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  // 动作类型清单（供前端筛选下拉）
  const actions = db
    .prepare("SELECT DISTINCT action FROM audit_logs ORDER BY action")
    .all()
    .map((r) => r.action);

  res.json({ logs: rows, actions, total, page, limit });
});

// ========== 管理员：数据导出（CSV） ==========

function csvEscape(v) {
  if (v === null || v === undefined) return "";
  let s = String(v);
  // ★ 防 CSV 公式注入：以 = + - @ 或制表符/回车开头的单元格在 Excel 中会被
  //   当作公式执行（DDE 攻击可致任意命令执行）。加单引号前缀强制按文本处理。
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function toCsv(headers, rows) {
  // \uFEFF BOM：保证 Excel 正确识别 UTF-8 中文
  const lines = [headers.map(csvEscape).join(",")];
  for (const row of rows) {
    lines.push(row.map(csvEscape).join(","));
  }
  return "\uFEFF" + lines.join("\r\n");
}

const EXPORTS = {
  users: () => {
    const rows = db
      .prepare(
        `SELECT u.id, u.email, u.role, u.status, u.referral_code, u.referred_by, u.created_at,
                COUNT(o.id) AS order_count,
                COALESCE(SUM(CASE WHEN o.status = 'paid' THEN o.amount END), 0) AS total_spent
         FROM users u
         LEFT JOIN orders o ON o.user_id = u.id
         GROUP BY u.id
         ORDER BY u.id`
      )
      .all();
    return toCsv(
      ["ID", "邮箱", "角色", "状态", "邀请码", "邀请人ID", "注册时间", "订单数", "累计消费"],
      rows.map((r) => [r.id, r.email, r.role, r.status, r.referral_code, r.referred_by, r.created_at, r.order_count, r.total_spent])
    );
  },
  orders: () => {
    const rows = db
      .prepare(
        `SELECT o.id, u.email, p.name AS plan_name, p.price AS plan_price,
                o.amount, o.discount_amount, o.coupon_code, o.status, o.created_at, o.paid_at
         FROM orders o
         JOIN users u ON u.id = o.user_id
         JOIN plans p ON p.id = o.plan_id
         ORDER BY o.id`
      )
      .all();
    return toCsv(
      ["订单号", "用户", "套餐", "套餐原价", "实付金额", "优惠金额", "优惠券", "状态", "创建时间", "支付时间"],
      rows.map((r) => [r.id, r.email, r.plan_name, r.plan_price, r.amount, r.discount_amount, r.coupon_code, r.status, r.created_at, r.paid_at])
    );
  },
  commissions: () => {
    const rows = db
      .prepare(
        `SELECT c.id, ru.email AS referrer_email, rd.email AS referee_email,
                c.amount, c.reason, c.order_id, c.created_at
         FROM commissions c
         JOIN users ru ON ru.id = c.referrer_id
         JOIN users rd ON rd.id = c.referee_id
         ORDER BY c.id`
      )
      .all();
    return toCsv(
      ["ID", "邀请人", "被邀请人", "佣金金额", "类型", "关联订单", "时间"],
      rows.map((r) => [r.id, r.referrer_email, r.referee_email, r.amount, r.reason, r.order_id, r.created_at])
    );
  },
  tickets: () => {
    const rows = db
      .prepare(
        `SELECT t.id, u.email, t.subject, t.status, t.created_at, t.updated_at,
                (SELECT COUNT(*) FROM ticket_messages m WHERE m.ticket_id = t.id) AS message_count
         FROM tickets t
         JOIN users u ON u.id = t.user_id
         ORDER BY t.id`
      )
      .all();
    return toCsv(
      ["ID", "用户", "标题", "状态", "消息数", "创建时间", "更新时间"],
      rows.map((r) => [r.id, r.email, r.subject, r.status, r.message_count, r.created_at, r.updated_at])
    );
  },
};

app.get("/api/admin/export/:type", requireAdmin, (req, res) => {
  const type = String(req.params.type || "");
  const builder = EXPORTS[type];
  if (!builder) {
    return res.status(404).json({ error: "未知的导出类型" });
  }

  const csv = builder();
  logAudit(req, "admin.export", type);

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${type}-${new Date().toISOString().slice(0, 10)}.csv"`
  );
  res.send(csv);
});

// ---------- 404 与全局错误处理 ----------
// /api 下未匹配的路由返回 JSON（而非 Express 默认 HTML 页）
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "接口不存在" });
});

// 全局错误兜底：
// - body-parser 等中间件的 4xx 错误（413 体积超限 / 400 JSON 畸形）透传状态码
// - 5xx 永不向客户端返回堆栈/内部细节，详细信息只写入服务端日志
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) {
    console.error("[error]", err);
    if (res.headersSent) return;
    return res.status(500).json({ error: "服务器内部错误，请稍后再试" });
  }
  if (res.headersSent) return;
  // 4xx：body-parser 的消息是安全的（如 "request entity too large"）
  res.status(status).json({ error: err.message || "请求无效" });
});

// ---------- 定期清理（防存储耗尽） ----------
// 验证码表：已使用/过期超 1 天的记录定期删除（既是防表膨胀，也减少敏感数据滞留）
function cleanupEmailCodes() {
  try {
    db.prepare(
      "DELETE FROM email_codes WHERE consumed = 1 OR expires_at < datetime('now', '-1 day')"
    ).run();
  } catch (e) {
    console.error("[cleanup] email_codes:", e.message);
  }
}
cleanupEmailCodes();
const codeCleanupTimer = setInterval(cleanupEmailCodes, 6 * 3600_000);
codeCleanupTimer.unref?.();

// 审计日志保留策略（可选）：设置 AUDIT_RETENTION_DAYS=90 则自动清理 90 天前的日志。
// 默认不清理（审计日志只增不删）；长期运行的生产环境建议设置，防磁盘写满。
const AUDIT_RETENTION_DAYS = parseInt(process.env.AUDIT_RETENTION_DAYS, 10);
if (AUDIT_RETENTION_DAYS > 0) {
  const cleanupAudit = () => {
    try {
      db.prepare("DELETE FROM audit_logs WHERE created_at < datetime('now', ?)").run(
        `-${AUDIT_RETENTION_DAYS} days`
      );
    } catch (e) {
      console.error("[cleanup] audit_logs:", e.message);
    }
  };
  cleanupAudit();
  const auditTimer = setInterval(cleanupAudit, 24 * 3600_000);
  auditTimer.unref?.();
}

// ---------- 启动 ----------
app.listen(PORT, () => {
  console.log(`[server] 精靈學院 API 已启动: http://localhost:${PORT}`);
  console.log(`[server] 健康检查: http://localhost:${PORT}/api/health`);

  // 启动安全检查提示
  if (process.env.NODE_ENV !== "production") {
    console.warn("[安全] 当前为开发模式。生产部署前请设置 NODE_ENV=production 并配置以下项：");
    console.warn("       JWT_SECRET（必配，否则拒绝启动）/ CORS_ORIGIN / SMTP 发信");
  }
  if (!smtpEnabled) {
    console.warn("[mail] 未配置 SMTP：验证码仅在开发模式下回显到接口响应，生产环境必须配置 SMTP。");
  }
});