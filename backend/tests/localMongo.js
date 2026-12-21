// An isolated MongoDB process for HTTP integration tests. Never read or reuse
// MONGODB_URI, the shop's running database, or a developer's data directory.
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const mongoose = require('mongoose');

module.exports = async function localMongo(replica = false) {
  const socket = net.createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cf-test-mongo-'));
  const db = spawn('mongod', ['--dbpath', dir, '--bind_ip', '127.0.0.1', '--port', String(port), '--quiet', ...(replica ? ['--replSet', 'cfTest'] : [])], { windowsHide: true });
  let log = '';
  for (const stream of [db.stdout, db.stderr]) stream.on('data', data => { log = (log + data).slice(-3000); });
  const stopped = new Promise(resolve => db.once('close', resolve));
  const close = async () => {
    await mongoose.disconnect();
    if (db.pid && db.exitCode === null) db.kill();
    await stopped;
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 4 });
  };
  try {
    await once(db, 'spawn');
    const uri = 'mongodb://127.0.0.1:' + port + '/cf_test';
    if (replica) {
      const client = new mongoose.mongo.MongoClient(uri, { directConnection: true, serverSelectionTimeoutMS: 16000 });
      try {
        await client.connect();
        await client.db('admin').command({ replSetInitiate: { _id: 'cfTest', members: [{ _id: 0, host: '127.0.0.1:' + port }] } });
      } finally { await client.close(); }
    }
    await mongoose.connect(uri + (replica ? '?replicaSet=cfTest' : ''), { serverSelectionTimeoutMS: 20000 });
    if (db.exitCode !== null) throw new Error('Local test process exited');
    return close;
  } catch (e) {
    await close();
    if (e.code !== 'ENOENT') console.error(log);
    throw e;
  }
};
