/**
 * 数据库层 - 使用 Node.js 内置 SQLite（node:sqlite）
 * 零外部依赖，数据持久化到 server/data.db
 */
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { hashPassword } from "./auth.js";
import { generateReferralCode } from "./referral.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// 数据库文件路径：默认 server/data.db；可用 DB_PATH 环境变量重定向
// （用途：多实例部署共享库、测试/模糊测试隔离库）
const dbPath = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(__dirname, "data.db");

export const db = new DatabaseSync(dbPath);

// 启用外键约束
db.exec("PRAGMA foreign_keys = ON;");
// ---------- 多实例/多进程并发加固 ----------
// WAL：写者不阻塞读者，多进程可同时读写同一库文件
// busy_timeout：写锁冲突时等待而非立刻抛 SQLITE_BUSY
// synchronous=NORMAL：WAL 模式下兼顾 durability 与性能（断电最多丢最后一次 COMMIT 后的 checkpoint）
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA busy_timeout = 5000;");
db.exec("PRAGMA synchronous = NORMAL;");

// ---------- 建表 ----------
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    email         TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS plans (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT NOT NULL,
    price         REAL NOT NULL,
    period        TEXT NOT NULL DEFAULT '/ 每月',
    duration_days INTEGER NOT NULL DEFAULT 30,  -- 订阅时长（天）
    desc          TEXT NOT NULL DEFAULT '',
    features      TEXT NOT NULL DEFAULT '[]',   -- JSON 数组
    featured      INTEGER NOT NULL DEFAULT 0,
    badge         TEXT NOT NULL DEFAULT '',
    active        INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS orders (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id         INTEGER NOT NULL,
    plan_id         INTEGER NOT NULL,
    amount          REAL NOT NULL,
    discount_amount REAL NOT NULL DEFAULT 0,   -- 优惠券抵扣金额
    coupon_code     TEXT,                       -- 使用的优惠券码
    status          TEXT NOT NULL DEFAULT 'pending',  -- pending | paid | cancelled | refunded
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    paid_at    TEXT,
    expires_at TEXT,                             -- 订阅到期时间（支付成功时计算）
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (plan_id) REFERENCES plans(id)
  );

  -- 优惠券
  CREATE TABLE IF NOT EXISTS coupons (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    code        TEXT UNIQUE NOT NULL,
    kind        TEXT NOT NULL DEFAULT 'fixed',   -- fixed（立减）| percent（折扣）
    value       REAL NOT NULL,                    -- fixed: 立减金额；percent: 折扣百分比(0-100)
    min_amount  REAL NOT NULL DEFAULT 0,          -- 最低消费门槛
    max_uses    INTEGER NOT NULL DEFAULT 0,       -- 0 = 不限次数
    used_count  INTEGER NOT NULL DEFAULT 0,
    expires_at  TEXT,                             -- NULL = 永久
    active      INTEGER NOT NULL DEFAULT 1,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );

  -- 返佣记录（邀请人因被邀请人消费而获得的佣金）
  CREATE TABLE IF NOT EXISTS commissions (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    referrer_id  INTEGER NOT NULL,   -- 邀请人
    referee_id   INTEGER NOT NULL,   -- 被邀请人
    order_id     INTEGER,            -- 关联订单（可空）
    amount       REAL NOT NULL,
    reason       TEXT NOT NULL DEFAULT 'order',  -- order | signup | manual
    created_at   TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (referrer_id) REFERENCES users(id),
    FOREIGN KEY (referee_id) REFERENCES users(id)
  );

  -- 工单及消息
  CREATE TABLE IF NOT EXISTS tickets (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL,
    subject    TEXT NOT NULL,
    status     TEXT NOT NULL DEFAULT 'open',  -- open | closed
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  -- 邮箱验证码（注册/找回密码等场景复用）
  CREATE TABLE IF NOT EXISTS email_codes (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    email      TEXT NOT NULL,
    code       TEXT NOT NULL,
    purpose    TEXT NOT NULL DEFAULT 'register',  -- register | reset 等
    expires_at TEXT NOT NULL,
    consumed   INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_email_codes_email ON email_codes(email, purpose);

  -- 操作日志（审计）
  CREATE TABLE IF NOT EXISTS audit_logs (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_id    INTEGER,             -- 操作者用户 ID（空 = 访客/系统）
    actor_email TEXT,
    action      TEXT NOT NULL,       -- 如 user.register / order.pay / admin.user.update
    target      TEXT,                -- 操作对象描述
    detail      TEXT,                -- 附加信息（JSON 字符串）
    ip          TEXT,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS ticket_messages (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_id  INTEGER NOT NULL,
    author_id  INTEGER NOT NULL,
    author_role TEXT NOT NULL DEFAULT 'user',  -- user | admin
    body       TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (ticket_id) REFERENCES tickets(id),
    FOREIGN KEY (author_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  -- 官网内容（JSON 存储，key 如 'home'），供后台编辑、官网动态渲染
  CREATE TABLE IF NOT EXISTS site_content (
    key        TEXT PRIMARY KEY,
    value      TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// ---------- 数据迁移：为旧库补充 role / status 字段 ----------
const userCols = db.prepare("PRAGMA table_info(users)").all().map((c) => c.name);
if (!userCols.includes("role")) {
  db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'");
  console.log("[db] 迁移：users 表新增 role 字段");
}
if (!userCols.includes("status")) {
  db.exec("ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active'");
  console.log("[db] 迁移：users 表新增 status 字段");
}

// ---------- 数据迁移：邀请返佣 / 优惠券 / 工单 ----------
if (!userCols.includes("referral_code")) {
  // SQLite 不支持 ALTER 加 UNIQUE 列，用唯一索引替代（NULL 值不受唯一约束影响）
  db.exec("ALTER TABLE users ADD COLUMN referral_code TEXT");
  db.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_referral_code ON users(referral_code)"
  );
  console.log("[db] 迁移：users 表新增 referral_code 字段");
}
if (!userCols.includes("referred_by")) {
  db.exec("ALTER TABLE users ADD COLUMN referred_by INTEGER");
  console.log("[db] 迁移：users 表新增 referred_by 字段");
}
// token 版本号：修改/重置密码后 +1，使所有旧 JWT 立即失效
if (!userCols.includes("token_version")) {
  db.exec("ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0");
  console.log("[db] 迁移：users 表新增 token_version 字段");
}

// 验证码错误尝试计数（防爆破）
const codeCols = db.prepare("PRAGMA table_info(email_codes)").all().map((c) => c.name);
if (!codeCols.includes("attempts")) {
  db.exec("ALTER TABLE email_codes ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0");
  console.log("[db] 迁移：email_codes 表新增 attempts 字段");
}

const orderCols = db.prepare("PRAGMA table_info(orders)").all().map((c) => c.name);
if (!orderCols.includes("discount_amount")) {
  db.exec("ALTER TABLE orders ADD COLUMN discount_amount REAL NOT NULL DEFAULT 0");
  console.log("[db] 迁移：orders 表新增 discount_amount 字段");
}
if (!orderCols.includes("coupon_code")) {
  db.exec("ALTER TABLE orders ADD COLUMN coupon_code TEXT");
  console.log("[db] 迁移：orders 表新增 coupon_code 字段");
}
if (!orderCols.includes("expires_at")) {
  db.exec("ALTER TABLE orders ADD COLUMN expires_at TEXT");
  console.log("[db] 迁移：orders 表新增 expires_at 字段");
}

const planCols = db.prepare("PRAGMA table_info(plans)").all().map((c) => c.name);
if (!planCols.includes("duration_days")) {
  db.exec("ALTER TABLE plans ADD COLUMN duration_days INTEGER NOT NULL DEFAULT 30");
  console.log("[db] 迁移：plans 表新增 duration_days 字段");
}

// 为已有用户补发邀请码
const usersWithoutCode = db
  .prepare("SELECT id FROM users WHERE referral_code IS NULL")
  .all();
if (usersWithoutCode.length) {
  const update = db.prepare("UPDATE users SET referral_code = ? WHERE id = ?");
  for (const u of usersWithoutCode) {
    let code;
    // 避免碰撞
    do {
      code = generateReferralCode();
    } while (db.prepare("SELECT 1 FROM users WHERE referral_code = ?").get(code));
    update.run(code, u.id);
  }
  console.log(`[db] 迁移：为 ${usersWithoutCode.length} 个已有用户生成邀请码`);
}

// ---------- 种子数据：默认套餐（与前端一致） ----------
const planCount = db.prepare("SELECT COUNT(*) AS c FROM plans").get().c;

if (planCount === 0) {
  const insert = db.prepare(`
    INSERT INTO plans (name, price, period, duration_days, desc, features, featured, badge, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  const seedPlans = [
    {
      name: "月付体验",
      price: 19.9,
      period: "/ 每月",
      durationDays: 30,
      desc: "入门首选，轻松体验",
      features: [
        "100GB / 月 使用流量",
        "5 个同时在线设备",
        "30+ 全网落地节点",
        "Netflix、HBO、Abema 等",
        "人工远程协助",
      ],
      featured: 0,
      badge: "",
    },
    {
      name: "轻度包月",
      price: 29.9,
      period: "/ 每月",
      durationDays: 30,
      desc: "日常使用，性价比之选",
      features: [
        "150GB 使用流量",
        "5 个同时在线设备",
        "30+ 全网落地节点",
        "Netflix、HBO、Abema 等",
        "优先技术支持",
      ],
      featured: 1,
      badge: "最受欢迎",
    },
    {
      name: "小流量年付",
      price: 88,
      period: "/ 每月",
      durationDays: 365,
      desc: "长期使用的实惠之选",
      features: [
        "20 个落地节点",
        "年付更优惠",
        "适合轻度使用者",
        "Netflix、HBO 等",
        "人工远程协助",
      ],
      featured: 0,
      badge: "",
    },
  ];

  const insertMany = (plans) => {
    db.exec("BEGIN");
    try {
      for (const p of plans) {
        insert.run(
          p.name,
          p.price,
          p.period,
          p.durationDays ?? 30,
          p.desc,
          JSON.stringify(p.features),
          p.featured,
          p.badge
        );
      }
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };

  // 多实例同时首启时可能重复种子：唯一约束冲突 = 别的实例已写入，忽略即可
  try {
    insertMany(seedPlans);
    console.log("[db] 已初始化默认套餐数据");
  } catch (e) {
    if (/UNIQUE/i.test(e.message)) {
      console.log("[db] 套餐数据已由其他实例初始化，跳过");
    } else throw e;
  }
}

// ---------- 种子数据：默认管理员账号 ----------
// ⚠️ 生产环境务必通过环境变量 ADMIN_EMAIL / ADMIN_PASSWORD 修改，或登录后立即改密
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "admin@example.com";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "admin123456";

const adminExists = db
  .prepare("SELECT id FROM users WHERE email = ?")
  .get(ADMIN_EMAIL);

if (!adminExists) {
  try {
    db.prepare("INSERT INTO users (email, password_hash, role, status) VALUES (?, ?, 'admin', 'active')").run(
      ADMIN_EMAIL,
      hashPassword(ADMIN_PASSWORD)
    );
    console.log(`[db] 已创建默认管理员: ${ADMIN_EMAIL}（请尽快修改密码！）`);
  } catch (e) {
    // 多实例同时首启：email UNIQUE 冲突 = 其他实例已创建，忽略
    if (!/UNIQUE/i.test(e.message)) throw e;
    console.log("[db] 管理员账号已由其他实例创建，跳过");
  }
}

// ---------- 种子数据：默认站点设置 ----------
const defaultSettings = {
  site_name: "精靈學院",
  site_name_en: "RioLU.443",
  support_email: "support@example.com",
  notice: "", // 站点公告，留空则不显示
};

const upsertSetting = db.prepare(
  "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING"
);
for (const [key, value] of Object.entries(defaultSettings)) {
  upsertSetting.run(key, value);
}

// ---------- 种子数据：演示优惠券 ----------
const couponCount = db.prepare("SELECT COUNT(*) AS c FROM coupons").get().c;
if (couponCount === 0) {
  try {
    db.prepare(
      "INSERT INTO coupons (code, kind, value, min_amount, max_uses) VALUES (?, ?, ?, ?, ?)"
    ).run("WELCOME10", "percent", 10, 0, 0);
    console.log("[db] 已创建演示优惠券: WELCOME10（九折，不限次数）");
  } catch (e) {
    if (!/UNIQUE/i.test(e.message)) throw e;
    console.log("[db] 演示优惠券已由其他实例创建，跳过");
  }
}

console.log("[db] SQLite 已连接:", dbPath);