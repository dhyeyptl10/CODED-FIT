const { AppError } = require('./http');

const MAGIC = {
  'image/jpeg': b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': b => b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/webp': b => b.slice(0, 4).toString('latin1') === 'RIFF' && b.slice(8, 12).toString('latin1') === 'WEBP'
};
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Width and height from the file header, so the stored size is not taken on trust. */
function imageSize(buf, mime) {
  try {
    if (mime === 'image/png') return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    if (mime === 'image/webp') {
      const kind = buf.slice(12, 16).toString('latin1');
      if (kind === 'VP8X') return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
      if (kind === 'VP8L') {
        const b = buf.readUInt32LE(21);
        return { width: 1 + (b & 0x3fff), height: 1 + ((b >> 14) & 0x3fff) };
      }
      if (kind === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    }
    if (mime === 'image/jpeg') {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) return null;
        const marker = buf[i + 1];
        const len = buf.readUInt16BE(i + 2);
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
          return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
        }
        i += 2 + len;
      }
    }
  } catch {
    return null;
  }
  return null;
}


function validateImage(buf, mime) {
  const size = Object.hasOwn(MAGIC, mime) && MAGIC[mime](buf) && imageSize(buf, mime);
  if (!size || !size.width || !size.height || size.width * size.height > 50000000 || Math.max(size.width, size.height) > 12000) {
    throw new AppError(400, 'Choose a valid JPG, PNG or WebP picture up to 50 megapixels.');
  }
  return size;
}

function validateVideo(buf, mime) {
  const webm = buf.length > 8 && buf.readUInt32BE(0) === 0x1a45dfa3 && buf.includes('webm');
  const container = buf.length > 12 && buf.toString('latin1', 4, 8) === 'ftyp';
  const brand = buf.toString('latin1', 8, 12);
  if (mime === 'video/webm' && webm) return;
  if (mime === 'video/quicktime' && container && brand === 'qt  ') return;
  if (mime === 'video/mp4' && container && /^(iso[m2-9]|mp4[12]|avc1|M4V |MSNV|dash)$/.test(brand)) return;
  throw new AppError(400, 'The file does not match the selected video format.');
}

module.exports = { validateImage, validateVideo, EXT };
