const router = require("express").Router();
const auth = require("../middlewares/auth.middleware");
const requireFamily = require("../middlewares/requireFamily.middleware");
const validateObjectId = require("../middlewares/validateObjectId.middleware");
const requirePermission = require("../middlewares/requirePermission.middleware");
const { validateBody } = require("../middlewares/validate.middleware");
const {
  createCardSchema,
  updateCardSchema,
  createCardPurchaseSchema,
  payCardInvoiceSchema,
} = require("../validators/schemas");
const controller = require("../controllers/card.controller");

router.use(auth, requireFamily);

router.get("/", controller.list);
router.post("/", requirePermission("plan.manage"), validateBody(createCardSchema), controller.create);

router.put("/:id", validateObjectId("id"), requirePermission("plan.manage"), validateBody(updateCardSchema), controller.update);
router.delete("/:id", validateObjectId("id"), requirePermission("plan.manage"), controller.remove);

router.get("/:id/invoice", validateObjectId("id"), controller.getInvoice);
router.post(
  "/:id/invoice/pay",
  validateObjectId("id"),
  validateBody(payCardInvoiceSchema),
  controller.payInvoice
);

router.post(
  "/:id/purchases",
  validateObjectId("id"),
  validateBody(createCardPurchaseSchema),
  controller.addPurchase
);
router.delete(
  "/:id/purchases/:purchaseId",
  validateObjectId("id"),
  validateObjectId("purchaseId"),
  controller.removePurchase
);

module.exports = router;
