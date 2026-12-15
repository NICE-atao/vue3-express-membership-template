/**
 * 鉴权模块
 * - 密码使用 Node 内置 crypto 的 scrypt 加盐哈希（安全，无需第三方库）
 * - 使用 jsonwebtoken 签发 / 校验 JWT
 * - JWT 内含 token 版本号（ver）：修改/重置密码后版本 +1，旧 token 立即失效
 */
import crypto from "node:crypto";
import jwt from "jsonwebtoken";

// ---------- JWT 密钥 ----------
// 生产环境（NODE_ENV=production）必须显式配置 JWT_SECRET，否则拒绝启动；
// 开发环境保留默认值方便本地调试。
export const JWT_SECRET =
  process.env.JWT_SECRET || "jingling-dev-secret-change-me";

if (process.env.NODE_ENV === "production") {
  if (!process.env.JWT_SECRET) {
    console.error(
      "[auth] 致命错误：生产环境必须设置环境变量 JWT_SECRET（随机长字符串），拒绝启动。"
    );
    process.exit(1);
  }
  // 弱密钥可被离线暴力破解（攻击者拿到任一 token 即可爆破签名密钥）
  if (process.env.JWT_SECRET.length < 32) {
    console.error(
      "[auth] 致命错误：生产环境 JWT_SECRET 至少 32 位（建议 64 位以上随机字符串，可用 node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\" 生成），拒绝启动。"
    );
    process.exit(1);
  }
}

const TOKEN_EXPIRES = "7d";

// ---------- 密码哈希 ----------
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  const [salt, hash] = String(stored).split(":");
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  // 恒定时间比较，防止时序攻击
  return crypto.timingSafeEqual(candidate, expected);
}

// 登录时用于「用户不存在」场景的假校验：消耗与真实校验相同的计算时间，
// 防止攻击者通过响应时间差枚举哪些邮箱已注册（timing 侧信道）
export const DUMMY_HASH = hashPassword(crypto.randomBytes(16).toString("hex"));

// ---------- JWT ----------
export function signToken(user) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.role || "user",
      ver: user.tokenVersion ?? 0, // token 版本号
    },
    JWT_SECRET,
    { expiresIn: TOKEN_EXPIRES }
  );
}

export function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
}

// ---------- Express 中间件：保护路由 ----------
export function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: "未登录" });
  }

  const payload = verifyToken(token);
  if (!payload) {
    return res.status(401).json({ error: "登录已过期，请重新登录" });
  }

  req.user = { id: payload.id, email: payload.email, ver: payload.ver ?? 0 };
  next();
}