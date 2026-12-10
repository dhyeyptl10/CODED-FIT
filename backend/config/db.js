const mongoose = require('mongoose');
const config = require('./env');

mongoose.set('strictQuery', true);

/** Connect or exit: the API never runs without its database. */
async function connectDB() {
  try {
    const conn = await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 8000 });
    console.log(`[mongo] connected to ${conn.connection.host}/${conn.connection.name}`);
    return conn;
  } catch (err) {
    // The URI may hold credentials, so it is not printed.
    console.error(`[mongo] could not connect: ${err.message}`);
    process.exit(1);
  }
}

module.exports = connectDB;
