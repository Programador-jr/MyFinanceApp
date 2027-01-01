const router = require("express").Router();
const auth = require("../middlewares/auth.middleware");
const requireFamily = require("../middlewares/requireFamily.middleware");
const validateObjectId = require("../middlewares/validateObjectId.middleware");
const { validateBody } = require("../middlewares/validate.middleware");
const {
  transactionBaseSchema,
  updateTransactionSchema,
  bulkTransactionsSchema,
  approveTransactionSchema,
} = require("../validators/schemas");
const controller = require("../controllers/transaction.controller");

router.use(auth, requireFamily);

router.post("/", validateBody(transactionBaseSchema), controller.create);
router.post("/bulk", validateBody(bulkTransactionsSchema), controller.bulkCreate);
router.get("/", controller.list);
router.get("/pending", controller.listPending);

router.get("/month", controller.byMonth);
router.get("/year", controller.byYear);
router.get("/range", controller.byRange);

router.get("/:id", validateObjectId("id"), controller.getById);
router.patch(
  "/:id/approve",
  validateObjectId("id"),
  validateBody(approveTransactionSchema),
  controller.approve
);
router.put("/:id", validateObjectId("id"), validateBody(updateTransactionSchema), controller.update);
router.delete("/:id", validateObjectId("id"), controller.remove);

module.exports = router;
