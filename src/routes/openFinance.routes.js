const router = require("express").Router();
const auth = require("../middlewares/auth.middleware");
const requireFamily = require("../middlewares/requireFamily.middleware");
const validateObjectId = require("../middlewares/validateObjectId.middleware");
const { validateBody } = require("../middlewares/validate.middleware");
const {
  pluggyConnectTokenSchema,
  pluggyRegisterConnectionSchema,
  pluggySyncConnectionSchema,
  pluggyToggleAccountSchema,
} = require("../validators/schemas");
const controller = require("../controllers/openFinance.controller");

// Public Pluggy Webhook endpoint (verified via X-Pluggy-Signature HMAC-SHA256)
router.post("/webhook", controller.webhook);

// Authenticated Open Finance endpoints
router.use(auth, requireFamily);

router.get("/config", controller.getConfig);
router.get("/overview", controller.getOverview);
router.post("/connect-token", validateBody(pluggyConnectTokenSchema), controller.createConnectToken);

router.get("/connections", controller.listConnections);
router.post(
  "/connections",
  validateBody(pluggyRegisterConnectionSchema),
  controller.registerConnection
);
router.post(
  "/connections/:id/sync",
  validateObjectId("id"),
  validateBody(pluggySyncConnectionSchema),
  controller.syncConnection
);
router.patch(
  "/connections/:id/accounts/:pluggyAccountId",
  validateObjectId("id"),
  validateBody(pluggyToggleAccountSchema),
  controller.toggleAccountSync
);
router.delete("/connections/:id", validateObjectId("id"), controller.removeConnection);

module.exports = router;
