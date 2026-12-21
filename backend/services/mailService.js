/** Transactional email over SMTP. Without SMTP settings, nothing is sent. */
const config = require('../config/env');

let transport = null;
const isConfigured = () => !!(config.smtp.host && config.smtp.user && config.smtp.pass && config.smtp.from);

function getTransport() {
  if (!transport) {
    const nodemailer = require('nodemailer');
    transport = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      requireTLS: config.isProd && config.smtp.port !== 465,
      disableFileAccess: true, disableUrlAccess: true,
      connectionTimeout: 10000, socketTimeout: 15000,
      auth: { user: config.smtp.user, pass: config.smtp.pass }
    });
  }
  return transport;
}

/** Returns true when the message was handed to the SMTP server. */
async function send({ to, subject, text }) {
  if (!isConfigured()) return false;
  try {
    await getTransport().sendMail({ from: config.smtp.from, to, subject, text });
    return true;
  } catch (err) {
    console.error('[mail] send failed', err.code || 'SMTP');
    return false;
  }
}

async function verify() {
  if (!isConfigured()) throw new Error('SMTP missing');
  return getTransport().verify();
}

module.exports = { isConfigured, send, verify };
