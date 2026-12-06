/** Outgoing mail through the Resend HTTP API. Without RESEND_API_KEY nothing is sent (sendMail returns false). */
import type { Env } from '../env';

export interface Mail { to: string; subject: string; text: string; html: string }

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

export function resetPasswordMail(to: string, displayName: string, link: string, ttl: string): Mail {
  const subject = 'Đặt lại mật khẩu Cổng Game Làng Béo';
  const text = `Chào ${displayName},\n\nBấm vào link sau để đặt mật khẩu mới (hết hạn sau ${ttl}, chỉ dùng được một lần):\n${link}\n\nNếu bạn không yêu cầu, hãy bỏ qua thư này. Mật khẩu cũ vẫn dùng được.`;
  const html = `<p>Chào ${esc(displayName)},</p>
<p>Bấm vào nút dưới để đặt mật khẩu mới. Link hết hạn sau ${ttl} và chỉ dùng được một lần.</p>
<p><a href="${esc(link)}" style="display:inline-block;padding:10px 18px;background:#c5a15b;color:#17120f;border-radius:8px;text-decoration:none;font-weight:600">Đặt lại mật khẩu</a></p>
<p style="color:#777;font-size:13px">Nếu bạn không yêu cầu, hãy bỏ qua thư này. Mật khẩu cũ vẫn dùng được.</p>`;
  return { to, subject, text, html };
}

export async function sendMail(env: Env, mail: Mail): Promise<boolean> {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM) return false;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [mail.to], subject: mail.subject, text: mail.text, html: mail.html }),
  });
  // Never log the body we sent (it holds the reset link); the provider's status is enough.
  if (!res.ok) console.error(JSON.stringify({ level: 'error', msg: 'mail send failed', status: res.status }));
  return res.ok;
}
