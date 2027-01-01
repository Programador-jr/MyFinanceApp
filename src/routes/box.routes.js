const router = require("express").Router();
const auth = require("../middlewares/auth.middleware");
const requireFamily = require("../middlewares/requireFamily.middleware");
const validateObjectId = require("../middlewares/validateObjectId.middleware");
const requirePermission = require("../middlewares/requirePermission.middleware");
const { validateBody } = require("../middlewares/validate.middleware");
const { moveBoxSchema } = require("../validators/schemas");
const controller = require("../controllers/box.controller");

router.use(auth, requireFamily);

router.get("/", controller.list);
router.post("/", requirePermission("boxes.manage"), controller.create);
router.get("/market/cdi", controller.marketCdi);

router.get("/:id/transactions", validateObjectId("id"), controller.listTransactions);
router.post("/:id/move", validateObjectId("id"), validateBody(moveBoxSchema), controller.move);
router.put("/:id", validateObjectId("id"), requirePermission("boxes.manage"), controller.update);
router.delete("/:id", validateObjectId("id"), requirePermission("boxes.manage"), controller.remove);

module.exports = router;
