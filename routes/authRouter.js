const express = require('express');
const userRegController = require('../controllers/auth/userRegController');
const userLoginController = require('../controllers/auth/userLoginController');
const userLogoutController = require('../controllers/auth/userLogoutController');
const userResetPasswordController = require('../controllers/auth/userResetPasswordController');
const emailVerifyController = require('../controllers/auth/emailVerifyController');

const router = express.Router();

router.post('/register', userRegController);
router.post('/login', userLoginController);
router.post('/logout', userLogoutController);
router.post('/password-reset', userResetPasswordController.resetPassword);
router.post('/password-reset/:confirm_token', userResetPasswordController.confirmToken);
router.post('/verify-email/send', emailVerifyController.sendVerification);
router.post('/verify-email/:token', emailVerifyController.confirmVerification);

module.exports = router;
