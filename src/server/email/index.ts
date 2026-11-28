import "server-only";
import nodemailer from "nodemailer";

export function smtpConfigured() {
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

let transporter: ReturnType<typeof nodemailer.createTransport> | null = null;
function transport() {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT ?? 465);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transporter;
}

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(title: string, body: string, cta?: { label: string; url: string }) {
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table width="100%" style="max-width:480px;background:#ffffff;border-radius:12px;padding:32px" cellpadding="0" cellspacing="0">
<tr><td style="font-size:20px;font-weight:bold;padding-bottom:16px">Prism AI</td></tr>
<tr><td style="font-size:16px;font-weight:bold;padding-bottom:8px">${escape(title)}</td></tr>
<tr><td style="font-size:14px;line-height:1.6;color:#3f3f46">${body}</td></tr>
${cta ? `<tr><td style="padding-top:24px"><a href="${escape(cta.url)}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-size:14px">${escape(cta.label)}</a></td></tr>
<tr><td style="padding-top:16px;font-size:12px;color:#71717a">Se o botão não funcionar, copie este link: ${escape(cta.url)}</td></tr>` : ""}
<tr><td style="padding-top:24px;font-size:12px;color:#a1a1aa">Você recebeu este e-mail porque há uma conta Prism AI com este endereço. Se não foi você, ignore.</td></tr>
</table></td></tr></table></body></html>`;
}

async function send(to: string, subject: string, html: string, text: string) {
  if (!smtpConfigured()) throw new Error("SMTP não configurado");
  await transport().sendMail({ from: process.env.SMTP_FROM ?? process.env.SMTP_USER, to, subject, html, text });
}

export async function sendPasswordResetEmail(to: string, name: string, url: string) {
  await send(
    to,
    "Redefinir sua senha · Prism AI",
    layout(
      "Redefinir senha",
      `Olá, ${escape(name)}! Recebemos um pedido para redefinir a senha da sua conta. O link vale por 1 hora.`,
      { label: "Criar nova senha", url },
    ),
    `Olá, ${name}! Para redefinir sua senha do Prism AI, acesse: ${url} (vale por 1 hora).`,
  );
}

export async function sendVerificationEmail(to: string, name: string, url: string) {
  await send(
    to,
    "Confirme seu e-mail · Prism AI",
    layout(
      "Confirme seu e-mail",
      `Olá, ${escape(name)}! Confirme que este e-mail é seu. Você já pode usar o Prism AI normalmente — a confirmação só ajuda a recuperar a conta.`,
      { label: "Confirmar e-mail", url },
    ),
    `Olá, ${name}! Confirme seu e-mail do Prism AI: ${url}`,
  );
}
