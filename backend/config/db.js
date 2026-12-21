const mongoose = require('mongoose');
const config = require('./env');

mongoose.set('strictQuery', true);

async function verifyTopology(db) {
  const hello = await db.admin().command({ hello: 1 });
  if (!hello.setName && hello.msg !== 'isdbgrid') throw new Error('Transactions require a MongoDB replica set or sharded cluster.');
}

async function verifyIndexes() {
  for (const [model, field] of [['User', 'phone'], ['User', 'email'], ['PaymentEvent', 'eventId'], ['ReturnRequest', 'order']]) {
    const indexes = await mongoose.model(model).collection.indexes();
    const index = indexes.find(i => i.unique && i.key[field] === 1 && Object.keys(i.key).length === 1);
    if (!index || (field === 'phone' && index.partialFilterExpression?.phone?.$gt !== '')) {
      throw new Error('Check the unique index on ' + model + '.' + field);
    }
  }
}

/** Connect or exit: the API never runs without its database. */
async function connectDB() {
  if (config.isProd) require('../utils/production').enforce(process.env);
  try {
    const conn = await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 8000 });
    if (config.isProd) {
      await verifyTopology(mongoose.connection.db);
      await Promise.all(Object.values(mongoose.models).map(model => model.init()));
      await verifyIndexes();
    }
    console.log('[mongo] connected');
    return conn;
  } catch (err) {
    // The URI may hold credentials, so it is not printed.
    console.error('[mongo] startup failed', err.name, err.code || (err.message.startsWith('Transactions require') || err.message.startsWith('Check the unique') ? err.message : 'Check connectivity and unique indexes.'));
    process.exit(1);
  }
}

module.exports = connectDB;
module.exports.verifyTopology = verifyTopology;
module.exports.verifyIndexes = verifyIndexes;
