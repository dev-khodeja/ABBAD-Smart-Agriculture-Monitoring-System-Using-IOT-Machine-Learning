import nodemailer from 'nodemailer';

const smtpUser = process.env.SMTP_USER?.trim();
const smtpPass = process.env.SMTP_PASS?.replace(/\s+/g, '');
const tx = smtpUser && smtpPass
  ? nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user: smtpUser, pass: smtpPass },
    })
  : null;

export async function sendMail(to, subject, text, attachments, replyTo) {
  if (!tx) {
    console.error('[Email] SMTP is not configured. Set SMTP_USER and SMTP_PASS in server/.env.');
    return false;
  }
  try {
    await tx.sendMail({ from: smtpUser, to, subject, text, attachments, ...(replyTo && { replyTo }) });
    return true;
  } catch (e) {
    console.error(`[Email] Send failed (${e.code || 'UNKNOWN'}${e.responseCode ? `, SMTP ${e.responseCode}` : ''}): ${e.message}`);
    return false;
  }
}

export const mailConfigured = !!tx;
export const ownerEmail = smtpUser || null;
