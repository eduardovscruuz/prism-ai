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

const SPECTRUM = ["#FF5C5C", "#FF9F43", "#FFD84D", "#3DDC84", "#4DA8FF", "#A78BFA"];

function appUrl() {
  return (process.env.BETTER_AUTH_URL ?? "https://prismai-chat.up.railway.app").replace(/\/$/, "");
}

/** Layout de e-mail em tabelas (compatível com Gmail/Outlook): cabeçalho preto com a logo, faixa do espectro, card branco. */
export function layout(title: string, body: string, cta?: { label: string; url: string }) {
  const logo = `${appUrl()}/brand/prism-logo.jpg`;
  const stripe = SPECTRUM.map((c) => `<td style="height:4px;background:${c};font-size:0;line-height:0">&nbsp;</td>`).join("");
  return `<!doctype html><html lang="pt-BR"><head><meta name="color-scheme" content="light only"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;background:#0b0b0c;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#18181b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b0b0c"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">
  <tr><td style="padding:0 0 20px 4px">
    <table role="presentation" cellpadding="0" cellspacing="0"><tr>
      <td><img src="${logo}" width="40" height="40" alt="Prism AI" style="display:block;border-radius:10px;border:1px solid #27272a"></td>
      <td style="padding-left:12px;color:#fafafa;font-size:15px;font-weight:700;letter-spacing:3px">PRISM AI</td>
    </tr></table>
  </td></tr>
  <tr><td style="background:#ffffff;border-radius:14px;overflow:hidden">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${stripe}</tr></table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
      <tr><td style="padding:32px 32px 8px;font-size:20px;font-weight:700;color:#09090b">${escape(title)}</td></tr>
      <tr><td style="padding:0 32px;font-size:15px;line-height:1.6;color:#3f3f46">${body}</td></tr>
      ${cta ? `<tr><td style="padding:28px 32px 4px"><a href="${escape(cta.url)}" style="display:inline-block;background:#09090b;color:#ffffff;text-decoration:none;padding:13px 22px;border-radius:10px;font-size:15px;font-weight:600">${escape(cta.label)}</a></td></tr>
      <tr><td style="padding:16px 32px 0;font-size:12px;line-height:1.5;color:#71717a">Se o botão não funcionar, copie e cole este link no navegador:<br><a href="${escape(cta.url)}" style="color:#2563eb;word-break:break-all">${escape(cta.url)}</a></td></tr>` : ""}
      <tr><td style="padding:28px 32px 32px;font-size:12px;line-height:1.5;color:#a1a1aa;border-top:1px solid #f4f4f5">Você recebeu este e-mail porque há uma conta Prism AI com este endereço. Se não foi você, pode ignorar: nada muda na sua conta.</td></tr>
    </table>
  </td></tr>
  <tr><td align="center" style="padding:20px 0 0;font-size:12px;color:#71717a">Prism AI · <a href="${appUrl()}" style="color:#a1a1aa">${appUrl().replace(/^https?:\/\//, "")}</a> · e-mail automático, não responda</td></tr>
</table></td></tr></table></body></html>`;
}

async function send(to: string, subject: string, html: string, text: string) {
  if (!smtpConfigured()) throw new Error("SMTP não configurado");
  // Remetente: nome "Prism AI" sempre; o endereço é o da conta SMTP (o Gmail não deixa enviar como outro endereço).
  const from = process.env.SMTP_FROM ?? `"Prism AI" <${process.env.SMTP_USER}>`;
  await transport().sendMail({ from, to, subject, html, text, ...(process.env.SMTP_REPLY_TO ? { replyTo: process.env.SMTP_REPLY_TO } : {}) });
}

export async function sendPasswordResetEmail(to: string, name: string, url: string) {
  await send(
    to,
    "Redefinir sua senha · Prism AI",
    layout(
      "Redefinir senha",
      `Olá, ${escape(name)}! Recebemos um pedido para criar uma nova senha para a sua conta. O link vale por <strong>1 hora</strong>.`,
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
