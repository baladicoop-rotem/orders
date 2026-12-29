import nodemailer from "nodemailer";

let _transport: nodemailer.Transporter | null = null;

export function getTransport() {
  if (!_transport) {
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
  return _transport;
}

export async function sendMail(to: string, subject: string, html: string) {
  // Local development without Gmail credentials: print instead of sending,
  // so codes and confirmations can still be tested. Never in production.
  if (!process.env.GMAIL_USER && process.env.NODE_ENV !== "production") {
    const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    console.log(`[mail to ${to}] ${subject}\n${text}`);
    return;
  }
  const from = `בלדי בקטמון <${process.env.GMAIL_USER}>`;
  await getTransport().sendMail({ from, to, subject, html });
}
