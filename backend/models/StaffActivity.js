const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  role: String,
  action: String,
  target: String,
  at: { type: Date, default: Date.now, expires: '90d' }
});

module.exports = mongoose.model('StaffActivity', schema);
