import { generateOtp, hmacHex, uuid } from './crypto';
import { getLimits, type Env } from './env';
import { ApiError, bad } from './errors';
import { enforce } from './ratelimit';

export type OtpChannel = 'phone' | 'email';

const PHONE_IN = /^[6-9]\d{9}$/;
const EMAIL = /^[^\s@]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

/** 规范化手机号（只支持印度 +91）和邮箱。格式不对抛 400。 */
export function normalizeTarget(channel: OtpChannel, raw: unknown): string {
  if (typeof raw !== 'string' || raw.length > 254) throw bad(`${channel} is invalid`);
  if (channel === 'phone') {
    let d = raw.replace(/[\s()-]/g, '');
    if (d.startsWith('+91')) d = d.slice(3);
    else if (d.startsWith('0091')) d = d.slice(4);
    else if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
    else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
    if (!PHONE_IN.test(d)) throw bad('phone must be a 10-digit Indian mobile number');
    return `+91${d}`;
  }
  const e = raw.trim().toLowerCase();
  if (!EMAIL.test(e)) throw bad('email is invalid');
  return e;
}

export function otpTestMode(env: Env) {
  return env.OTP_TEST_MODE === 'true';
}

/** 手机号验证码的送达方式：短信或 WhatsApp。验证的都是同一个手机号身份。 */
export type PhoneVia = 'sms' | 'whatsapp';

export function whatsappAvailable(env: Env): boolean {
  return otpTestMode(env) || !!(env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID);
}
export function smsAvailable(env: Env): boolean {
  return otpTestMode(env) || !!(env.MSG91_AUTH_KEY && env.MSG91_TEMPLATE_ID);
}

export function channelAvailable(env: Env, channel: OtpChannel): boolean {
  if (otpTestMode(env)) return true;
  return channel === 'phone'
    ? smsAvailable(env) || whatsappAvailable(env)
    : !!(env.RESEND_API_KEY && env.EMAIL_FROM);
}

const codeHash = (env: Env, id: string, code: string) =>
  hmacHex(env.TOKEN_SECRET, `otp|${id}|${code}`);

/** 测试时可以替换真实的发送函数。 */
export let otpSender = deliver;
export function setOtpSender(fn: typeof deliver) {
  otpSender = fn;
}

async function deliver(
  env: Env,
  channel: OtpChannel,
  target: string,
  code: string,
  via: PhoneVia = 'sms',
) {
  if (channel === 'phone' && via === 'whatsapp') {
    // Meta WhatsApp Cloud API，Authentication 模板（正文 {{1}} 是验证码，带"复制验证码"按钮）
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: target.slice(1),
          type: 'template',
          template: {
            name: env.WHATSAPP_TEMPLATE || 'login_code',
            language: { code: env.WHATSAPP_LANG || 'en' },
            components: [
              { type: 'body', parameters: [{ type: 'text', text: code }] },
              {
                type: 'button',
                sub_type: 'url',
                index: '0',
                parameters: [{ type: 'text', text: code }],
              },
            ],
          },
        }),
      },
    );
    if (!res.ok) throw new Error(`whatsapp ${res.status} ${await res.text().catch(() => '')}`);
    return;
  }
  if (channel === 'phone') {
    // MSG91 Flow API：模板里用 ##otp## 变量。模板需先在 DLT 平台备案。
    const res = await fetch('https://control.msg91.com/api/v5/flow', {
      method: 'POST',
      headers: { authkey: env.MSG91_AUTH_KEY!, 'content-type': 'application/json' },
      body: JSON.stringify({
        template_id: env.MSG91_TEMPLATE_ID,
        short_url: '0',
        recipients: [{ mobiles: target.slice(1), otp: code }],
      }),
    });
    if (!res.ok) throw new Error(`msg91 ${res.status} ${await res.text().catch(() => '')}`);
    return;
  }
  const html = `<div style="font-family:Arial,sans-serif;max-width:420px;margin:auto;padding:24px;background:#1a1226;color:#fff;border-radius:16px">
<div style="font-weight:900;font-size:22px;color:#f6c453">KHELO24</div>
<p style="color:#ddd5eb">Your login code / आपका लॉगिन कोड:</p>
<div style="font-size:34px;font-weight:900;letter-spacing:8px;color:#fff">${code}</div>
<p style="color:#8f83a8;font-size:12px">Valid for 10 minutes. Never share this code with anyone. If you did not request it, ignore this email.</p></div>`;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [target],
      subject: `${code} is your KHELO24 login code`,
      html,
      text: `Your KHELO24 login code is ${code}. Valid for 10 minutes. Never share it.`,
    }),
  });
  if (!res.ok) throw new Error(`resend ${res.status} ${await res.text().catch(() => '')}`);
}

/** 发验证码。返回 otpId；测试模式下额外返回 devCode。 */
export async function sendOtp(
  env: Env,
  channel: OtpChannel,
  target: string,
  ip: string,
  now: number,
  via: PhoneVia = 'sms',
) {
  const ok =
    channel === 'email'
      ? channelAvailable(env, 'email')
      : via === 'whatsapp'
        ? whatsappAvailable(env)
        : smsAvailable(env);
  if (!ok) throw new ApiError('OTP_UNAVAILABLE', `${channel} (${via}) login is not configured`);
  const limits = getLimits(env);
  const db = env.DB;
  await enforce(db, `otp:ip:${ip}`, limits.otpPerIp, 600, now);
  const last = await db
    .prepare(
      'SELECT created_at FROM otp_codes WHERE kind = ? AND target = ? ORDER BY created_at DESC LIMIT 1',
    )
    .bind(channel, target)
    .first<{ created_at: number }>();
  if (last && now - last.created_at < limits.otpResendSec * 1000) {
    const retryAfter = Math.ceil((last.created_at + limits.otpResendSec * 1000 - now) / 1000);
    throw new ApiError('RATE_LIMITED', 'please wait before requesting another code', {
      retryAfter,
    });
  }
  await enforce(db, `otp:target:${target}`, limits.otpPerTargetHour, 3600, now);

  const id = `o_${uuid()}`;
  const code = generateOtp();
  const expiresAt = now + limits.otpTtlSec * 1000;
  await db
    .prepare(
      'INSERT INTO otp_codes (id, kind, target, code_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .bind(id, channel, target, await codeHash(env, id, code), now, expiresAt)
    .run();
  if (!otpTestMode(env)) {
    try {
      await otpSender(env, channel, target, code, via);
    } catch (e) {
      console.error('otp delivery failed', e);
      throw new ApiError('OTP_UNAVAILABLE', 'could not send the code, try again later');
    }
  }
  return {
    otpId: id,
    expiresAt,
    resendAfter: limits.otpResendSec,
    ...(otpTestMode(env) ? { devCode: code } : {}),
  };
}

/** 核对验证码，成功返回 { channel, target }，同一个验证码只能用一次。 */
export async function checkOtp(env: Env, otpId: string, code: string, now: number) {
  const db = env.DB;
  const limits = getLimits(env);
  const row = await db
    .prepare(
      'SELECT id, kind, target, code_hash, attempts, expires_at, consumed_at FROM otp_codes WHERE id = ?',
    )
    .bind(otpId)
    .first<{
      id: string;
      kind: OtpChannel;
      target: string;
      code_hash: string;
      attempts: number;
      expires_at: number;
      consumed_at: number | null;
    }>();
  if (!row || row.consumed_at !== null) throw new ApiError('OTP_INVALID', 'code is not valid');
  if (row.expires_at < now || row.attempts >= limits.otpMaxAttempts)
    throw new ApiError('OTP_EXPIRED', 'code expired, request a new one');
  if (!/^\d{6}$/.test(code) || (await codeHash(env, row.id, code)) !== row.code_hash) {
    await db
      .prepare('UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?')
      .bind(row.id)
      .run();
    throw new ApiError('OTP_INVALID', 'code is not valid', {
      attemptsLeft: Math.max(0, limits.otpMaxAttempts - row.attempts - 1),
    });
  }
  // 原子地标记为已用：并发的第二个请求标记不上
  const r = await db
    .prepare('UPDATE otp_codes SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL')
    .bind(now, row.id)
    .run();
  if (r.meta.changes !== 1) throw new ApiError('OTP_INVALID', 'code is not valid');
  return { channel: row.kind, target: row.target };
}

export async function cleanupOtp(db: D1Database, now: number) {
  await db
    .prepare('DELETE FROM otp_codes WHERE created_at < ?')
    .bind(now - 2 * 86_400_000)
    .run();
}
