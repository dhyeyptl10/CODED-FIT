const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const FitProfile = require('../models/FitProfile');
const { bodyDir } = require('../middleware/upload');
const { removeFor: removeAvatar } = require('./avatarController');
const { AppError, ah, num, str, bool } = require('../utils/http');

const CONSENT_VERSION = 'body-photo-v1';
const SHAPES = ['athletic', 'hourglass', 'rectangle', 'pear', 'inverted_triangle', 'plus'];
const FITS = ['slim', 'regular', 'relaxed', 'oversized'];
const LENGTHS = ['cropped', 'standard', 'longline'];

// Same bounds as the model, checked here so the message is plain.
const RANGES = {
  heightCm: [120, 230, 'Height'],
  weightKg: [35, 200, 'Weight'],
  chestIn: [25, 65, 'Chest'],
  waistIn: [20, 60, 'Waist'],
  hipIn: [25, 65, 'Hips'],
  shoulderIn: [12, 30, 'Shoulders'],
  sleeveIn: [15, 40, 'Sleeve'],
  inseamIn: [20, 42, 'Inseam'],
  neckIn: [11, 24, 'Neck']
};

// A shirt that already fits well, measured lying flat (circumferences, so pit-to-pit × 2).
// Kept as typed so the tailor can cut from the garment itself, not only from our conversion.
const GARMENT_RANGES = {
  chestIn: [30, 70, 'Shirt chest'],
  waistIn: [26, 68, 'Shirt waist'],
  shoulderIn: [12, 30, 'Shirt shoulder'],
  sleeveIn: [15, 40, 'Shirt sleeve'],
  lengthIn: [22, 40, 'Shirt length'],
  collarIn: [12, 24, 'Collar']
};
const GARMENT_REQUIRED = ['chestIn', 'shoulderIn', 'sleeveIn', 'lengthIn'];

function referenceGarment(raw) {
  if (!raw || typeof raw !== 'object') throw new AppError(400, 'Add the measurements of your best-fitting shirt.');
  const out = {};
  for (const [key, [min, max, label]] of Object.entries(GARMENT_RANGES)) {
    if (raw[key] === undefined || raw[key] === null || raw[key] === '') {
      if (GARMENT_REQUIRED.includes(key)) throw new AppError(400, `Add the ${label.toLowerCase()}.`);
      continue;
    }
    const v = num(raw[key]);
    if (!Number.isFinite(v) || v < min || v > max) throw new AppError(400, `${label} must be between ${min} and ${max} inches.`);
    out[key] = Math.round(v * 10) / 10;
  }
  out.measuredAt = new Date();
  return out;
}

/** Picks the measurements present in body; throws on any that are out of range. */
function measurements(body) {
  const out = {};
  for (const [key, [min, max, label]] of Object.entries(RANGES)) {
    if (body[key] === undefined || body[key] === null || body[key] === '') continue;
    const v = num(body[key]);
    if (!Number.isFinite(v) || v < min || v > max) {
      const unit = key === 'heightCm' ? ' cm' : key === 'weightKg' ? ' kg' : ' inches';
      throw new AppError(400, `${label} must be between ${min} and ${max}${unit}.`);
    }
    out[key] = Math.round(v * 10) / 10;
  }
  if (body.bodyShape !== undefined) {
    if (!SHAPES.includes(body.bodyShape)) throw new AppError(400, 'Choose a body shape from the list.');
    out.bodyShape = body.bodyShape;
  }
  if (body.preferredFit !== undefined) {
    if (!FITS.includes(body.preferredFit)) throw new AppError(400, 'Choose a fit from the list.');
    out.preferredFit = body.preferredFit;
  }
  if (body.preferredLength !== undefined) {
    if (!LENGTHS.includes(body.preferredLength)) throw new AppError(400, 'Choose a length from the list.');
    out.preferredLength = body.preferredLength;
  }
  return out;
}

// Stored names are generated here; still refuse anything that could leave the folder.
const ownFile = name =>
  name && /^[a-f0-9]{24}-[a-f0-9]{16}\.(jpg|webp|png)$/.test(name) ? path.join(bodyDir, name) : null;

async function removeFiles(...names) {
  await Promise.all(names.map(n => (ownFile(n) ? fs.unlink(ownFile(n)).catch(() => {}) : null)));
}

const { validateImage, EXT } = require('../utils/media');
const { scanUpload } = require('../services/uploadScan');

function checkImage(file, label) {
  if (!file) throw new AppError(400, `The ${label} is missing. Process the photo again.`);
  const size = validateImage(file.buffer, file.mimetype);
  if (!size || size.width < 100 || size.height < 200 || size.width > 4096 || size.height > 4096) {
    throw new AppError(400, `The ${label} must be between 100×200 and 4096×4096 pixels.`);
  }
  return size;
}

/** Validates the pose analysis the browser sends with the photo. */
function parseScan(raw) {
  const again = 'Process the photo again.';
  let s;
  try {
    s = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    throw new AppError(400, `The body analysis could not be read. ${again}`);
  }
  if (!s || typeof s !== 'object' || !Array.isArray(s.landmarks) || s.landmarks.length !== 33) {
    throw new AppError(400, `The body analysis is incomplete. ${again}`);
  }
  const landmarks = s.landmarks.map(p => {
    if (!Array.isArray(p) || p.length !== 4) throw new AppError(400, `The body analysis is incomplete. ${again}`);
    const [x, y, z, v] = p.map(Number);
    const ok = [x, y, z, v].every(Number.isFinite) && x > -1 && x < 2 && y > -1 && y < 2 && Math.abs(z) < 10 && v >= 0 && v <= 1;
    if (!ok) throw new AppError(400, `The body analysis has values out of range. ${again}`);
    return [x, y, z, v].map(n => Math.round(n * 10000) / 10000);
  });
  const estimates = {};
  for (const key of ['chestIn', 'waistIn', 'hipIn', 'shoulderIn', 'sleeveIn', 'inseamIn']) {
    const v = num(s.estimates && s.estimates[key]);
    if (Number.isFinite(v) && v > 5 && v < 80) estimates[key] = Math.round(v * 10) / 10;
  }
  const score = num(s.quality && s.quality.score);
  const warnings = Array.isArray(s.quality && s.quality.warnings)
    ? s.quality.warnings.slice(0, 8).map(w => str(w, 200)).filter(Boolean)
    : [];
  const top = num(s.bodyTop);
  const bottom = num(s.bodyBottom);
  if (!(top >= 0 && bottom <= 1 && bottom - top > 0.3)) throw new AppError(400, `The body outline is missing. ${again}`);
  return {
    model: str(s.model, 80) || 'unknown',
    landmarks,
    bodyTop: Math.round(top * 10000) / 10000,
    bodyBottom: Math.round(bottom * 10000) / 10000,
    quality: { score: Number.isFinite(score) ? Math.max(0, Math.min(100, Math.round(score))) : 0, warnings },
    estimates,
    analyzedAt: new Date()
  };
}

const withFiles = q => q.select('+photo.file +photo.cutoutFile');

exports.getMyFitProfile = ah(async (req, res) => {
  const profile = await FitProfile.findOne({ userId: req.user._id });
  res.json({ success: true, fitProfile: profile || null });
});

exports.saveFitProfile = ah(async (req, res) => {
  const body = req.body || {};
  const values = measurements(body);
  let profile = await FitProfile.findOne({ userId: req.user._id });
  if (!profile) {
    if (!values.heightCm || !values.weightKg) throw new AppError(400, 'Add your height and weight first.');
    profile = new FitProfile({ userId: req.user._id });
  }
  Object.assign(profile, values);
  const hasPhoto = !!(profile.photo && profile.photo.uploadedAt);
  if (body.source === 'reference_garment') {
    profile.referenceGarment = referenceGarment(body.referenceGarment);
    profile.source = 'reference_garment';
  } else {
    profile.source = body.source === 'photo_scan' && hasPhoto ? 'photo_scan' : hasPhoto ? profile.source : 'manual';
  }
  await profile.save();
  res.json({ success: true, message: 'Your body profile is saved.', fitProfile: profile });
});

/**
 * Saves a body scan: the photo, its cut-out and the pose analysis, plus the measurements
 * the person confirmed. Multipart fields: photo, cutout, scan (JSON), profile (JSON), consent.
 */
exports.saveBodyScan = ah(async (req, res) => {
  if (!bool(req.body.consent)) {
    throw new AppError(400, 'Agree to photo processing before saving your photo.');
  }
  const photo = req.files && req.files.photo && req.files.photo[0];
  const cutout = req.files && req.files.cutout && req.files.cutout[0];
  const photoSize = checkImage(photo, 'photo');
  const cutSize = checkImage(cutout, 'cut-out');
  await scanUpload(photo.buffer);
  await scanUpload(cutout.buffer);
  const scan = parseScan(req.body.scan);
  let profileBody;
  try {
    profileBody = JSON.parse(req.body.profile || '{}');
  } catch {
    throw new AppError(400, 'The measurements could not be read.');
  }
  const values = measurements(profileBody || {});
  if (!values.heightCm) throw new AppError(400, 'Add your height so the photo can be measured.');

  let profile = await withFiles(FitProfile.findOne({ userId: req.user._id }));
  if (!profile) {
    if (!values.weightKg) throw new AppError(400, 'Add your weight.');
    profile = new FitProfile({ userId: req.user._id });
  }

  const name = mime => `${req.user._id}-${crypto.randomBytes(8).toString('hex')}.${EXT[mime]}`;
  const photoName = name(photo.mimetype);
  const cutName = name(cutout.mimetype);
  await fs.writeFile(path.join(bodyDir, photoName), photo.buffer, { mode: 0o600 });
  await fs.writeFile(path.join(bodyDir, cutName), cutout.buffer, { mode: 0o600 });

  const old = [profile.photo && profile.photo.file, profile.photo && profile.photo.cutoutFile];
  Object.assign(profile, values);
  profile.consent = { photoProcessing: true, acceptedAt: new Date(), version: CONSENT_VERSION };
  profile.photo = {
    file: photoName,
    cutoutFile: cutName,
    width: photoSize.width,
    height: photoSize.height,
    cutoutWidth: cutSize.width,
    cutoutHeight: cutSize.height,
    bytes: photo.size + cutout.size,
    uploadedAt: new Date()
  };
  profile.scan = scan;
  profile.source = 'photo_scan';
  try {
    await profile.save();
  } catch (err) {
    await removeFiles(photoName, cutName);
    throw err;
  }
  await removeFiles(...old);
  res.status(201).json({ success: true, message: 'Your body profile is saved.', fitProfile: profile });
});

/** Streams the owner's photo or cut-out. These files have no public URL. */
exports.getBodyImage = ah(async (req, res) => {
  const kind = req.params.kind;
  if (kind !== 'photo' && kind !== 'cutout') throw new AppError(404, 'Not found.');
  const profile = await withFiles(FitProfile.findOne({ userId: req.user._id }));
  const file = profile && profile.photo && ownFile(kind === 'photo' ? profile.photo.file : profile.photo.cutoutFile);
  if (!file) throw new AppError(404, 'You have no body photo saved.');
  res.set({
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin'
  });
  res.sendFile(file, err => {
    if (err && !res.headersSent) res.status(404).json({ success: false, message: 'You have no body photo saved.' });
  });
});

/** Deletes the photo, cut-out and pose analysis; keeps the measurements. */
exports.deleteBodyScan = ah(async (req, res) => {
  const profile = await withFiles(FitProfile.findOne({ userId: req.user._id }));
  if (!profile) throw new AppError(404, 'You have no body profile saved.');
  await removeFiles(profile.photo && profile.photo.file, profile.photo && profile.photo.cutoutFile);
  profile.photo = undefined;
  profile.scan = undefined;
  profile.consent = { photoProcessing: false };
  if (profile.source === 'photo_scan') profile.source = 'manual';
  await profile.save();
  res.json({ success: true, message: 'Your photo and its analysis are deleted.', fitProfile: profile });
});

/** Deletes the whole body profile, photos and the 3D body included. */
exports.deleteFitProfile = ah(async (req, res) => {
  await removeAvatar(req.user._id);
  const profile = await withFiles(FitProfile.findOne({ userId: req.user._id }));
  if (profile) {
    await removeFiles(profile.photo && profile.photo.file, profile.photo && profile.photo.cutoutFile);
    await profile.deleteOne();
  }
  res.json({ success: true, message: 'Your body profile is deleted.' });
});

exports.getRecommendation = ah(async (req, res) => {
  const profile = req.user ? await FitProfile.findOne({ userId: req.user._id }) : null;
  if (!profile) {
    return res.json({
      success: true,
      recommendation: { hasProfile: false, recommendedSize: null, note: 'Save your body profile to get a size suggestion.' }
    });
  }
  res.json({
    success: true,
    recommendation: {
      hasProfile: true,
      recommendedSize: profile.recommendedSize,
      preferredFit: profile.preferredFit,
      note: `Suggested size ${profile.recommendedSize}, from the chest measurement in your profile.`
    }
  });
});
