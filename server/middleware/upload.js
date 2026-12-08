const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const root = path.join(__dirname, '../uploads');
const mediaDir = path.join(root, 'media');
const tmpDir = path.join(root, 'tmp');
for (const d of [mediaDir, tmpDir]) fs.mkdirSync(d, { recursive: true });

const IMAGE = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const VIDEO = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime' };

function badUpload(msg) {
  const e = new Error(msg);
  e.code = 'BAD_UPLOAD';
  return e;
}

function filter(allowed) {
  return (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (allowed[ext] && allowed[ext] === file.mimetype) return cb(null, true);
    cb(badUpload('Upload a JPG, PNG or WebP image, or an MP4, WebM or MOV video.'));
  };
}

const named = dir =>
  multer.diskStorage({
    destination: (req, file, cb) => cb(null, dir),
    filename: (req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${path.extname(file.originalname).toLowerCase()}`)
  });

/** Admin product media: images up to 10 MB, videos up to 60 MB. */
const mediaUpload = multer({
  storage: named(mediaDir),
  limits: { fileSize: 60 * 1024 * 1024, files: 1 },
  fileFilter: filter({ ...IMAGE, ...VIDEO })
});

/** Try-on photos: images only, kept just long enough to read. */
const photoUpload = multer({
  storage: named(tmpDir),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: filter(IMAGE)
});

module.exports = { mediaUpload, photoUpload, IMAGE, VIDEO };
// Back-compat for code that did `upload.single(...)`.
module.exports.single = (...a) => photoUpload.single(...a);
