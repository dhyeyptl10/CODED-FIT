const config = require('../config/env');

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  if (err.isOperational) {
    return res.status(err.statusCode || 400).json({ success: false, message: err.message, ...(err.extra || {}) });
  }
  if (err.name === 'ValidationError') {
    const messages = Object.values(err.errors).map(e => e.message);
    return res.status(400).json({ success: false, message: messages.join(' ') });
  }
  if (err.name === 'CastError') {
    return res.status(404).json({ success: false, message: 'That item could not be found.' });
  }
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'value';
    return res.status(409).json({ success: false, message: `That ${field} is already in use.` });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, message: 'The request body is not valid JSON.' });
  }
  if (err.type === 'entity.too.large' || err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ success: false, message: 'That upload is too large.' });
  }
  // A file that is not there, or a path that leaves the folder (express.static / send).
  if (err.status === 404 || err.status === 403 || err.statusCode === 404) {
    return res.status(404).json({ success: false, message: 'Not found.' });
  }
  if (err.code === 'BAD_UPLOAD') {
    return res.status(400).json({ success: false, message: err.message });
  }
  console.error('[error]', req.method, req.originalUrl, config.isProd ? err.message : err.stack || err);
  res.status(500).json({ success: false, message: 'Something went wrong on our side. Please try again.' });
};

module.exports = errorHandler;
