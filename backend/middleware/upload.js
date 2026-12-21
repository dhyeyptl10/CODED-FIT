const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const root = path.join(__dirname, '../uploads');
const mediaDir = path.join(root, 'media');
const tmpDir = path.join(root, 'tmp');
// Body photos. Never mounted on a static route: only fitProfileController streams them, to their owner.
const bodyDir = path.join(root, 'private', 'bodies');
for (const d of [mediaDir, tmpDir, bodyDir]) fs.mkdirSync(d, { recursive: true });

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
  storage: named(tmpDir), // Private until validated.
  limits: { fileSize: 60 * 1024 * 1024, files: 1, fields: 0 },
  fileFilter: filter({ ...IMAGE, ...VIDEO })
});

/** Try-on photos: images only, kept just long enough to read. */
const photoUpload = multer({
  storage: named(tmpDir),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 8, fieldSize: 4096 },
  fileFilter: filter(IMAGE)
});

/** Body scan: the photo (JPEG/WebP) and its cut-out (PNG/WebP), held in memory until checked. */
const bodyUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 2, fields: 4, fieldSize: 64 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = file.fieldname === 'photo'
      ? ['image/jpeg', 'image/webp'].includes(file.mimetype)
      : file.fieldname === 'cutout' && ['image/png', 'image/webp'].includes(file.mimetype);
    if (ok) return cb(null, true);
    cb(badUpload('The body photo must be a JPG or WebP image.'));
  }
}).fields([{ name: 'photo', maxCount: 1 }, { name: 'cutout', maxCount: 1 }]);

/** One picture for the 3D studio (the customer, or a piece), only held in memory. */
const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1, fields: 8, fieldSize: 4 * 1024 },
  fileFilter: (req, file, cb) => (Object.values(IMAGE).includes(file.mimetype) ? cb(null, true) : cb(badUpload('Upload a JPG, PNG or WebP picture.')))
});

module.exports = { mediaUpload, photoUpload, bodyUpload, avatarUpload, bodyDir, mediaDir, IMAGE, VIDEO };
// Back-compat for code that did `upload.single(...)`.
module.exports.single = (...a) => photoUpload.single(...a);
