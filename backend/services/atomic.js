const mongoose = require('mongoose');
const config = require('../config/env');

// MongoDB sessions propagate to all Mongoose operations within the callback.
// Local standalone databases retain the development workflow.
mongoose.set('transactionAsyncLocalStorage', true);
module.exports = function atomic(work) {
  const type = mongoose.connection.getClient()?.topology?.description.type;
  if (!config.isProd && type === 'Single') return work();
  return mongoose.connection.transaction(work, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
};
