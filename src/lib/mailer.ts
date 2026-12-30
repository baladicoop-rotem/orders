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
  await getTransport().sendMail({ from, to, subject, html });
}
