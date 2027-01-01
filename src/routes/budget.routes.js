const router = require("express").Router();
const auth = require("../middlewares/auth.middleware");
const requireFamily = require("../middlewares/requireFamily.middleware");
const validateObjectId = require("../middlewares/validateObjectId.middleware");
const requirePermission = require("../middlewares/requirePermission.middleware");
const { validateBody } = require("../middlewares/validate.middleware");
const { createBudgetSchema, updateBudgetSchema } = require("../validators/schemas");
const controller = require("../controllers/budget.controller");

router.use(auth, requireFamily);

router.get("/", controller.list);
router.get("/status", controller.status);
router.post("/", requirePermission("plan.manage"), validateBody(createBudgetSchema), controller.create);
router.put("/:id", validateObjectId("id"), requirePermission("plan.manage"), validateBody(updateBudgetSchema), controller.update);
router.delete("/:id", validateObjectId("id"), requirePermission("plan.manage"), controller.remove);

module.exports = router;
