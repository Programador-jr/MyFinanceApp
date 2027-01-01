const router = require("express").Router();
const auth = require("../middlewares/auth.middleware");
const requireFamily = require("../middlewares/requireFamily.middleware");
const validateObjectId = require("../middlewares/validateObjectId.middleware");
const requirePermission = require("../middlewares/requirePermission.middleware");
const { validateBody } = require("../middlewares/validate.middleware");
const {
  createRecurringIncomeSchema,
  updateRecurringIncomeSchema,
  receiveRecurringIncomeSchema,
} = require("../validators/schemas");
const controller = require("../controllers/recurringIncome.controller");

router.use(auth, requireFamily);

router.get("/", controller.list);
router.post("/", requirePermission("plan.manage"), validateBody(createRecurringIncomeSchema), controller.create);
router.put("/:id", validateObjectId("id"), requirePermission("plan.manage"), validateBody(updateRecurringIncomeSchema), controller.update);
router.delete("/:id", validateObjectId("id"), requirePermission("plan.manage"), controller.remove);
router.post(
  "/:id/receive",
  validateObjectId("id"),
  validateBody(receiveRecurringIncomeSchema),
  controller.receive
);

module.exports = router;
