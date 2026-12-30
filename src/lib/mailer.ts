import nodemailer from "nodemailer";

let _transport: nodemailer.Transporter | null = null;

// Two ways to send: any SMTP relay (SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASS,
// e.g. Brevo's free tier, which needs no Gmail App Password), or Gmail SMTP
// (GMAIL_USER/GMAIL_APP_PASSWORD). SMTP_HOST wins when both are set.
function usingSmtpRelay() {
  return Boolean(process.env.SMTP_HOST);
}

function fromAddress() {
  return process.env.MAIL_FROM || process.env.GMAIL_USER || process.env.SMTP_USER || "";
}

export function getTransport() {
  if (!_transport) {
    if (usingSmtpRelay()) {
      const port = Number(process.env.SMTP_PORT || 587);
      _transport = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port,
        secure: port === 465,
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
        pool: true,
        maxConnections: 5,
        maxMessages: 100,
      });
    } else {
      _transport = nodemailer.createTransport({
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        auth: {
          user: process.env.GMAIL_USER,
          pass: process.env.GMAIL_APP_PASSWORD,
        },
        pool: true,
        maxConnections: 5,
        maxMessages: 100,
      });
    }
  }
  return _transport;
}

export async function sendMail(to: string, subject: string, html: string) {
  // Local development without mail credentials: print instead of sending,
  // so codes and confirmations can still be tested. Never in production.
  if (!usingSmtpRelay() && !process.env.GMAIL_USER && process.env.NODE_ENV !== "production") {
    const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    console.log(`[mail to ${to}] ${subject}\n${text}`);
    return;
  }
  const from = `בלדי בקטמון <${fromAddress()}>`;
  try {
    await getTransport().sendMail({ from, to, subject, html });
  } catch (e) {
    if ((e as { code?: string }).code === "EAUTH") console.error("mail auth diagnostics", authDiagnostics());
    throw e;
  }
}

// Describes the configured credentials without revealing them, to tell a
// mistyped login from a wrong kind of key in the logs.
function authDiagnostics() {
  const relay = usingSmtpRelay();
  const user = (relay ? process.env.SMTP_USER : process.env.GMAIL_USER) ?? "";
  const pass = (relay ? process.env.SMTP_PASS : process.env.GMAIL_APP_PASSWORD) ?? "";
  return {
    mode: relay ? "smtp-relay" : "gmail",
    host: relay ? process.env.SMTP_HOST : "smtp.gmail.com",
    port: relay ? process.env.SMTP_PORT || "587" : "465",
    userDomain: user.includes("@") ? user.split("@").pop() : "(no @)",
    userHasWhitespace: user !== user.trim() || /\s/.test(user),
    passLength: pass.length,
    passPrefix: pass.indexOf("-") > 0 && pass.indexOf("-") < 12 ? pass.slice(0, pass.indexOf("-") + 1) : "(none)",
    passHasWhitespace: /\s/.test(pass),
  };
}
