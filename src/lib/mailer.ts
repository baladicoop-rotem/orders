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
  const from = `בלדי בקטמון <${process.env.GMAIL_USER}>`;
  await getTransport().sendMail({ from, to, subject, html });
}
