/**
 * 邮件发送模块（注册验证码等）
 *
 * 两种模式：
 * 1. SMTP 模式：配置了环境变量 SMTP_HOST 时，通过 nodemailer 真实发信
 * 2. 开发模式：未配置 SMTP 时不真实发信，调用方应把验证码直接返回给
 *    前端展示（接口响应里带 devCode 字段），方便本地调试
 *
 * ★ 生产环境 SMTP 配置示例（.env 或系统环境变量）：
 *   SMTP_HOST=smtp.example.com
 *   SMTP_PORT=465
 *   SMTP_SECURE=true          # 465 用 true，587 用 false
 *   SMTP_USER=no-reply@example.com
 *   SMTP_PASS=授权码或密码
 *   MAIL_FROM="我的网站 <no-reply@example.com>"
 */
import nodemailer from "nodemailer";

export const smtpEnabled = !!process.env.SMTP_HOST;

let transporter = null;
if (smtpEnabled) {
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 465),
    secure: String(process.env.SMTP_SECURE || "true") === "true",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

/**
 * 发送验证码邮件。
 * @returns {boolean} 是否真实发送成功（false = 开发模式或未配置）
 */
export async function sendVerifyCodeEmail(toEmail, code) {
  if (!smtpEnabled) return false;

  const from = process.env.MAIL_FROM || `noreply@${process.env.SMTP_HOST}`;
  await transporter.sendMail({
    from,
    to: toEmail,
    subject: "【验证】注册验证码",
    text: `你的注册验证码是：${code}\n\n验证码 10 分钟内有效。如果不是你本人操作，请忽略此邮件。`,
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px">
        <h2 style="margin:0 0 16px">注册验证码</h2>
        <p style="font-size:28px;font-weight:700;letter-spacing:6px;margin:0 0 16px">${code}</p>
        <p style="color:#6b7280;font-size:14px">验证码 10 分钟内有效。如果不是你本人操作，请忽略此邮件。</p>
      </div>`,
  });
  return true;
}