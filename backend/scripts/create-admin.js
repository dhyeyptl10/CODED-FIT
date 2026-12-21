// Operator-only bootstrap. Never promote a self-registered email automatically.
const mongoose = require('mongoose');
const config = require('../config/env');
const User = require('../models/User');
const { checkPassword, mobile } = require('../controllers/authController');

async function main() {
  const email = (process.env.BOOTSTRAP_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  const phone = process.env.BOOTSTRAP_ADMIN_PHONE ? mobile(process.env.BOOTSTRAP_ADMIN_PHONE) : '';
  if (phone === null || email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ||
      checkPassword(password) || password.length < 16) {
    throw new Error('Use a new email and a unique 16+ character password with letters and numbers. Phone is optional.');
  }
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 8000 });
  await User.init();
  if (await User.exists({ role: 'admin' })) throw new Error('An admin already exists. No account was changed.');
  if (await User.exists({ $or: [{ email }, ...(phone ? [{ phone }] : [])] })) {
    throw new Error('This identity is already registered. No account was changed.');
  }
  const account = new User({ name: 'Store admin', email, phone, role: 'admin' });
  await account.setPassword(password);
  await account.save();
  console.log('First admin created. Remove the bootstrap credentials from the environment.');
}

main().catch(err => {
  console.error(err.name === 'Error' ? err.message : 'Could not create admin. Check the database connection and unique indexes.');
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
