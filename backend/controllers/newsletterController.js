const Subscriber = require('../models/Subscriber');
const { AppError, ah, str } = require('../utils/http');

const EMAIL = /^[^s@]+@[^s@]+.[^s@]{2,}$/;

/** Save a newsletter sign-up. Signing up twice is not an error and reveals nothing. */
exports.subscribe = ah(async (req, res) => {
  const email = str(req.body?.email, 200).toLowerCase();
  if (!EMAIL.test(email)) throw new AppError(400, 'Enter a valid email address.');
  if (req.body?.consent !== true) throw new AppError(400, 'Tick the box to agree to receive emails.');
  await Subscriber.updateOne({ email }, { $setOnInsert: { email, consentAt: new Date() } }, { upsert: true });
  res.json({ success: true, message: 'You are on the list. Watch your inbox for new drops.' });
});
