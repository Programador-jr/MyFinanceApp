const router = require("express").Router();
const auth = require("../middlewares/auth.middleware");
const requireFamily = require("../middlewares/requireFamily.middleware");
const validateObjectId = require("../middlewares/validateObjectId.middleware");
const requirePermission = require("../middlewares/requirePermission.middleware");
const { validateBody } = require("../middlewares/validate.middleware");
const {
  createCategorySchema,
  updateCategorySchema,
} = require("../validators/schemas");
const controller = require("../controllers/category.controller");

router.use(auth, requireFamily);

router.get("/", controller.list);
router.post("/", requirePermission("plan.manage"), validateBody(createCategorySchema), controller.create);
router.put("/:id", validateObjectId("id"), requirePermission("plan.manage"), validateBody(updateCategorySchema), controller.update);
router.delete("/:id", validateObjectId("id"), requirePermission("plan.manage"), controller.remove);

module.exports = router;
