const router = require("express").Router();
const controller = require("../controllers/auth.controller");
const { validateBody, validateQuery } = require("../middlewares/validate.middleware");
const {
  registerSchema,
  loginSchema,
  googleAuthSchema,
  emailOnlySchema,
  resetPasswordSchema,
  verifyEmailQuerySchema,
} = require("../validators/schemas");

router.post("/register", validateBody(registerSchema), controller.register);
router.post("/login", validateBody(loginSchema), controller.login);
router.post("/google", validateBody(googleAuthSchema), controller.googleLogin);
router.post("/dev-demo-login", controller.devDemoLogin);

router.get("/verify-email", validateQuery(verifyEmailQuerySchema), controller.verifyEmail);
router.post("/resend-verification", validateBody(emailOnlySchema), controller.resendVerification);

router.post("/forgot-password", validateBody(emailOnlySchema), controller.forgotPassword);
router.post("/reset-password", validateBody(resetPasswordSchema), controller.resetPassword);

module.exports = router;
