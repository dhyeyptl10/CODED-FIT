/**
 * Photo try-on.
 * POST /api/try-on          → create a fitting (multipart `image` or JSON modelImageBase64)
 * GET  /api/try-on/history  → the signed-in user's recent fittings
 * GET  /api/try-on/:taskId  → poll a task (async providers)
 *
 * The user's photo goes to the configured provider for this one request and is
 * never stored. Without a provider the answer is 503 { unavailable: true }.
 */
const fs = require('fs/promises');
const { validateImage } = require('../utils/media');
const { scanUpload, checkDataImage } = require('../services/uploadScan');
const vto = require('../services/virtualTryOnService');
const Product = require('../models/Product');
const TryOnSession = require('../models/TryOnSession');
const { AppError, ah, isId } = require('../utils/http');

const GARMENT_BY_CATEGORY = { trousers: 'bottom', denim: 'bottom', 'trousers-denim': 'bottom', jackets: 'jacket', outerwear: 'jacket', accessories: 'accessories' };
const DATA_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

const config = require('../config/env');
const { previewUrl } = require('../services/previewLinks');
function absolute(req, url) {
  if (!url || /^https?:\/\//.test(url)) return url;
  const origin = config.publicUrl || (config.isProd ? config.clientUrls[0] : req.protocol + '://' + req.get('host'));
  return origin.replace(/\/$/, '') + url;
}

exports.createTryOn = ah(async (req, res) => {
  let modelImage = null;
  try {
    if (req.file) {
      const data = await fs.readFile(req.file.path);
      validateImage(data, req.file.mimetype);
      await scanUpload(data);
      modelImage = `data:${req.file.mimetype};base64,${data.toString('base64')}`;
    } else if (typeof req.body.modelImageBase64 === 'string') {
      if (!DATA_URL.test(req.body.modelImageBase64)) throw new AppError(400, 'Upload a JPG, PNG or WebP photo.');
      modelImage = req.body.modelImageBase64;
      await checkDataImage(modelImage);
    }
  } finally {
    if (req.file) await fs.unlink(req.file.path).catch(() => {});
  }
  if (!modelImage) throw new AppError(400, 'Add a photo of yourself first.');

  const { productId } = req.body;
  if (!isId(productId)) throw new AppError(400, 'Choose a piece to try on.');
  const product = await Product.findOne({ _id: productId, status: 'active' }).populate('category', 'slug').lean();
  if (!product) throw new AppError(404, 'This piece is no longer available.');
  const garmentType = GARMENT_BY_CATEGORY[product.category?.slug] || 'top';

  const provider = process.env.VTO_PROVIDER || 'youcam';
  const saveSession = t => req.user && t.resultImageUrl
    ? TryOnSession.create({ user: req.user._id, product: product._id, provider, resultImageUrl: t.resultImageUrl, fitScore: t.fitScore ?? undefined })
    : null;

  const { task, unavailable } = await vto.createTryOnTask({
    owner: req.user && String(req.user._id),
    modelImage,
    garmentImage: absolute(req, product.images[0]),
    garmentType,
    garmentMeta: { name: product.name, productId: String(product._id) },
    onComplete: saveSession
  });

  if (unavailable || task.unavailable) {
    const message = provider === 'local'
      ? 'Photo try-on is warming up. Start the try-on server and wait until it says the model is ready, then try again.'
      : 'Photo try-on is not switched on for this store yet.';
    return res.status(503).json({ success: false, unavailable: true, message });
  }
  if (task.status === 'failed') {
    return res.status(502).json({ success: false, message: task.error || 'The fitting could not be made. Please try again.' });
  }
  if (task.status === 'completed') await saveSession(task);
  res.status(task.status === 'completed' ? 200 : 202).json({
    success: true,
    taskId: task.id,
    status: task.status,
    resultImageUrl: absolute(req, previewUrl(task.resultImageUrl)),
    fitScore: task.fitScore ?? null,
    message: task.status === 'completed' ? task.message || 'Fitting ready' : 'Making your preview'
  });
});

exports.history = ah(async (req, res) => {
  const items = await TryOnSession.find({ user: req.user._id, createdAt: { $gt: new Date(Date.now() - 7 * 86400000) } }).sort({ createdAt: -1 }).limit(20).populate('product', 'name images').lean();
  for (const item of items) item.resultImageUrl = absolute(req, previewUrl(item.resultImageUrl));
  res.json({ success: true, items });
});

exports.getTryOnStatus = (req, res) => {
  const status = vto.getTryOnStatus(req.params.taskId, req.user && String(req.user._id));
  if (!status) return res.status(404).json({ success: false, message: 'That fitting has expired. Make a new one.' });
  if (status.resultImageUrl) status.resultImageUrl = absolute(req, previewUrl(status.resultImageUrl));
  if (status.status === 'failed' && status.message) status.error = status.message;
  res.json({ success: true, task: status });
};
