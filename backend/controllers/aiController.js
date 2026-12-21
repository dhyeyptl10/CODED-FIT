const ollamaService = require('../services/ollamaService');
const { checkDataImage, scanUpload } = require('../services/uploadScan');
const { validateImage } = require('../utils/media');

exports.chat = async (req, res, next) => {
  try {
    const { message, history = [] } = req.body;

    if (typeof message !== 'string' || !message.trim() || message.length > 4000) {
      return res.status(400).json({ success: false, message: 'Message content is required.' });
    }

    const userId = req.user ? req.user._id : null;
    const result = await ollamaService.chat({
      message,
      history: Array.isArray(history) ? history.slice(-4)
        .filter(m => ['user', 'assistant'].includes(m?.role) && typeof m.content === 'string')
        .map(m => ({ role: m.role, content: m.content.slice(0, 4000) })) : [],
      userId,
      userProfile: req.user?.fitProfile || null
    });

    res.json({
      success: true,
      response: result.response,
      toolsUsed: result.toolsUsed || [],
      products: result.products || [],
      data: result.data || null
    });
  } catch (err) {
    next(err);
  }
};

exports.analyzeVision = async (req, res, next) => {
  try {
    const { imageBase64, prompt } = req.body;

    if (typeof imageBase64 !== 'string' || !imageBase64) {
      return res.status(400).json({ success: false, message: 'Image data is required.' });
    }

    if (imageBase64.startsWith('data:')) await checkDataImage(imageBase64);
    else {
      const bytes = Buffer.from(imageBase64, 'base64');
      validateImage(bytes, bytes[0] === 0xff ? 'image/jpeg' : bytes[0] === 0x89 ? 'image/png' : 'image/webp');
      await scanUpload(bytes);
    }
    const result = await ollamaService.analyzeImage({
      imageBase64,
      prompt: prompt || 'Analyze face shape, shoulder width, and recommended bespoke collar style.'
    });

    res.json({
      success: true,
      analysis: result.analysis
    });
  } catch (err) {
    next(err);
  }
};
