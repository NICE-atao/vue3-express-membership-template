/**
 * 鉴权模块
 * - 密码使用 Node 内置 crypto 的 scrypt 加盐哈希（安全，无需第三方库）
 * - 使用 jsonwebtoken 签发 / 校验 JWT
 */
import crypto from "node:crypto";
import jwt from "jsonwebtoken";

// 生产环境务必替换为随机且保密的密钥（建议放环境变量）
export const JWT_SECRET = process.env.JWT_SECRET || "jingling-dev-secret-change-me";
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

// ---------- JWT ----------
export function signToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role || "user" },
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

  req.user = { id: payload.id, email: payload.email };
  next();
}