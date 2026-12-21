/** All /api routes. */
const express = require('express');
const { protect, optionalAuth, adminOnly, staffOnly } = require('../middleware/auth');
const { authLimiter, resetLimiter, aiLimiter, tryOnLimiter, avatarLimiter } = require('../middleware/rateLimiter');
const { mediaUpload, photoUpload, bodyUpload, avatarUpload } = require('../middleware/upload');

const auth = require('../controllers/authController');
const catalog = require('../controllers/catalogController');
const cart = require('../controllers/cartController');
const orders = require('../controllers/orderController');
const pay = require('../controllers/paymentController');
const account = require('../controllers/accountController');
const fit = require('../controllers/fitProfileController');
const tryOn = require('../controllers/tryOnController');
const avatar = require('../controllers/avatarController');
const admin = require('../controllers/adminController');
const ai = require('../controllers/aiController');
const customization = require('../controllers/customizationController');

const r = express.Router();

// Auth
r.post('/auth/register', authLimiter, auth.register);
r.post('/auth/login', authLimiter, auth.login);
r.post('/auth/staff-verify', authLimiter, auth.verifyStaff);
r.post('/auth/logout', protect, auth.logout);
r.get('/auth/me', protect, auth.me);
r.put('/auth/me', protect, auth.updateMe);
r.post('/auth/change-password', protect, authLimiter, auth.changePassword);
r.post('/auth/forgot-password', resetLimiter, auth.forgotPassword);
r.post('/auth/reset-password', authLimiter, auth.resetPassword);

// Catalogue
r.get('/products', catalog.listProducts);
r.get('/products/:idOrSlug', catalog.getProduct);
r.get('/products/:idOrSlug/reviews', catalog.listReviews);
r.post('/products/:idOrSlug/reviews', protect, catalog.createReview);
r.get('/categories', catalog.listCategories);
r.get('/fabrics', catalog.listFabrics);

// Cart and checkout
r.post('/cart/quote', optionalAuth, cart.quote);
r.get('/cart', protect, cart.get);
r.post('/cart/items', protect, cart.addItem);
r.post('/cart/custom', protect, cart.addCustom);
r.patch('/cart/items/:lineId', protect, cart.updateItem);
r.delete('/cart/items/:lineId', protect, cart.removeItem);
r.put('/cart/coupon', protect, cart.applyCoupon);
r.delete('/cart/coupon', protect, cart.removeCoupon);
r.post('/cart/merge', protect, cart.merge);
r.post('/checkout/quote', protect, orders.quote);

// Orders
r.post('/orders', protect, orders.create);
r.get('/orders', protect, orders.list);
r.get('/orders/:id', protect, orders.get);
r.post('/orders/:id/cancel', protect, orders.cancel);
r.post('/orders/:id/return', protect, orders.requestReturn);

// Payments (the webhook is mounted in app.js with a raw body parser)
r.post('/payments/razorpay/session', protect, pay.createSession);
r.get('/payments/razorpay/checkout', pay.checkoutPage);
r.post('/payments/razorpay/verify', protect, pay.verify);

// Account
r.get('/addresses', protect, account.listAddresses);
r.post('/addresses', protect, account.createAddress);
r.put('/addresses/:id', protect, account.updateAddress);
r.patch('/addresses/:id', protect, account.patchAddress);
r.delete('/addresses/:id', protect, account.deleteAddress);
r.get('/wishlist', protect, account.getWishlist);
r.post('/wishlist/:productId', protect, account.addWishlist);
r.delete('/wishlist/:productId', protect, account.removeWishlist);
r.get('/outfits', protect, account.listOutfits);
r.post('/outfits', protect, account.createOutfit);
r.delete('/outfits/:id', protect, account.deleteOutfit);
r.get('/fit-profile', protect, fit.getMyFitProfile);
r.post('/fit-profile', protect, fit.saveFitProfile);
r.get('/fit-profile/recommendation', optionalAuth, fit.getRecommendation);
r.delete('/fit-profile', protect, fit.deleteFitProfile);
r.post('/fit-profile/body-scan', protect, tryOnLimiter, bodyUpload, fit.saveBodyScan);
r.delete('/fit-profile/body-scan', protect, fit.deleteBodyScan);
r.get('/fit-profile/body-scan/:kind', protect, fit.getBodyImage);

// My 3D: the customer's own body and what it wears
r.get('/avatar', protect, avatar.getAvatar);
r.post('/avatar', protect, avatarLimiter, avatarUpload.single('photo'), avatar.createAvatar);
r.patch('/avatar', protect, avatar.updateAvatar);
r.delete('/avatar', protect, avatar.deleteAvatar);
r.post('/avatar/pieces', protect, tryOnLimiter, avatarUpload.single('garment'), avatar.addPiece);
r.delete('/avatar/pieces/:key', protect, avatar.removePiece);
r.get('/avatar/files/:name', protect, avatar.getFile);

// Try-on and assistant
r.post('/try-on', tryOnLimiter, optionalAuth, photoUpload.single('image'), tryOn.createTryOn);
r.get('/try-on/history', protect, tryOn.history);
r.get('/try-on/:taskId', optionalAuth, tryOn.getTryOnStatus);
r.post('/newsletter', resetLimiter, require('../controllers/newsletterController').subscribe);
r.post('/ai/chat', aiLimiter, optionalAuth, ai.chat);
r.post('/ai/vision', aiLimiter, ai.analyzeVision);
r.get('/customization/options', customization.getCustomizationOptions);
r.post('/customization/calculate-price', customization.calculatePrice);

// Only these operational endpoints are shared with managers. Keep all other
// routes below adminOnly so adding a new admin endpoint is safe by default.
const a = express.Router();
a.use(protect, staffOnly, admin.recordActivity);
a.get('/metrics', admin.metrics);
a.get('/inventory', admin.inventory);
a.patch('/inventory/:productId/:variantId', admin.setStock);
a.get('/orders', admin.listOrders);
a.get('/orders/:id', admin.getOrder);
a.patch('/orders/:id/status', admin.setOrderStatus);
a.get('/designs/:id', admin.getDesign);
a.get('/returns', admin.listReturns);
a.patch('/returns/:id', admin.updateReturn);

a.use(adminOnly);
a.get('/activity', admin.activity);
a.post('/uploads', mediaUpload.single('file'), admin.upload);
a.get('/products', admin.listProducts);
a.post('/products', admin.createProduct);
a.get('/products/:id', admin.getProduct);
a.put('/products/:id', admin.updateProduct);
a.patch('/products/:id', admin.editListing);
a.delete('/products/:id', admin.deleteProduct);
a.get('/categories', admin.listCategories);
a.post('/categories', admin.createCategory);
a.put('/categories/:id', admin.updateCategory);
a.delete('/categories/:id', admin.deleteCategory);
a.get('/coupons', admin.listCoupons);
a.post('/coupons', admin.createCoupon);
a.put('/coupons/:id', admin.updateCoupon);
a.post('/orders/:id/cancel', admin.cancelOrder);
a.post('/orders/:id/refund', admin.refundOrder);
a.post('/orders/:id/refund/complete', admin.completeRefund);
a.get('/customers', admin.listCustomers);
a.get('/customers/:id', admin.getCustomer);
a.patch('/customers/:id', admin.updateCustomer);
a.patch('/customers/:id/role', authLimiter, admin.changeRole);
r.use('/admin', a);

module.exports = r;
