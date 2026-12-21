const net = require('node:net');
const fs = require('node:fs');
const { once } = require('node:events');
const { AppError } = require('../utils/http');
const { validateImage } = require('../utils/media');

// Optional local ClamAV daemon. Only stream bytes to loopback, never send
// filenames, shell commands or customer photos to a third-party service.
async function scanUpload(input, timeoutMs = 30000) {
  if (!process.env.CLAMD_PORT && !require('../config/env').isProd) return;
  const port = Number(process.env.CLAMD_PORT);
  const unavailable = new AppError(503, 'File scanning is unavailable. Please try again later.');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw unavailable;
  const socket = net.createConnection({ host: '127.0.0.1', port });
  const timer = setTimeout(() => socket.destroy(unavailable), timeoutMs);
  try {
    await once(socket, 'connect');
    // Listen while streaming so connection errors during disk reads are handled.
    let failure;
    socket.on('error', err => { failure = err; });
    socket.write('zINSTREAM\0');
    const chunks = Buffer.isBuffer(input) ? [input] : fs.createReadStream(input);
    for await (const chunk of chunks) {
      if (failure || socket.destroyed) throw unavailable;
      const size = Buffer.alloc(4);
      size.writeUInt32BE(chunk.length);
      socket.write(size);
      if (!socket.write(chunk)) await once(socket, 'drain');
    }
    socket.write(Buffer.alloc(4));
    let response = '';
    for await (const chunk of socket) {
      response += chunk.toString();
      if (response.length > 4096) throw unavailable;
      if (response.includes('\0')) break;
    }
    if (/ FOUND\0$/.test(response)) throw new AppError(400, 'The security scan rejected this upload.');
    if (response !== 'stream: OK\0') throw unavailable;
  } catch (e) {
    throw e instanceof AppError ? e : unavailable;
  } finally {
    clearTimeout(timer);
    socket.destroy();
  }
}

async function checkDataImage(url) {
  const type = typeof url === 'string' && /^data:(image\/(?:jpeg|png|webp));base64,/.exec(url);
  if (!type) throw new AppError(400, 'Use a JPG, PNG or WebP picture.');
  const bytes = Buffer.from(url.slice(type[0].length), 'base64');
  validateImage(bytes, type[1]);
  await scanUpload(bytes);
}

module.exports = { scanUpload, checkDataImage };
