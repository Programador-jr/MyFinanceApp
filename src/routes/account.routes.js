const router = require("express").Router();
const auth = require("../middlewares/auth.middleware");
const requireFamily = require("../middlewares/requireFamily.middleware");
const validateObjectId = require("../middlewares/validateObjectId.middleware");
const requirePermission = require("../middlewares/requirePermission.middleware");
const controller = require("../controllers/account.controller");

router.use(auth, requireFamily);

router.post("/", requirePermission("plan.manage"), controller.create);
router.get("/", controller.list);

router.post("/:id/pay", validateObjectId("id"), controller.pay);
router.post("/:id/adjust-subscription", validateObjectId("id"), requirePermission("plan.manage"), controller.adjustSubscription);
router.patch("/:id/status", validateObjectId("id"), requirePermission("plan.manage"), controller.updateStatus);
router.get("/:id/installments", validateObjectId("id"), controller.listInstallments);
router.get("/:id/payments", validateObjectId("id"), controller.listPayments);
router.get("/:id", validateObjectId("id"), controller.getById);
router.put("/:id", validateObjectId("id"), requirePermission("plan.manage"), controller.update);
router.delete("/:id", validateObjectId("id"), requirePermission("plan.manage"), controller.remove);

module.exports = router;
