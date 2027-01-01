const router = require("express").Router();
const auth = require("../middlewares/auth.middleware");
const requireFamily = require("../middlewares/requireFamily.middleware");
const validateObjectId = require("../middlewares/validateObjectId.middleware");
const requirePermission = require("../middlewares/requirePermission.middleware");
const { validateBody } = require("../middlewares/validate.middleware");
const {
  updateDashboardPreferencesSchema,
  createPatrimonyItemSchema,
  updatePatrimonyItemSchema,
} = require("../validators/schemas");
const controller = require("../controllers/dashboard.controller");

router.use(auth, requireFamily);
router.get("/summary", controller.summary);
router.patch("/preferences", validateBody(updateDashboardPreferencesSchema), controller.updatePreferences);
router.post("/patrimony", requirePermission("patrimony.manage"), validateBody(createPatrimonyItemSchema), controller.createPatrimonyItem);
router.put(
  "/patrimony/:itemId",
  validateObjectId("itemId"),
  requirePermission("patrimony.manage"),
  validateBody(updatePatrimonyItemSchema),
  controller.updatePatrimonyItem
);
router.delete("/patrimony/:itemId", validateObjectId("itemId"), requirePermission("patrimony.manage"), controller.deletePatrimonyItem);

module.exports = router;
