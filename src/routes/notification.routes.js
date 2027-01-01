const router = require("express").Router();
const auth = require("../middlewares/auth.middleware");
const validateObjectId = require("../middlewares/validateObjectId.middleware");
const notificationController = require("../controllers/notification.controller");

router.use(auth);

router.get("/", notificationController.list);
router.post("/check", notificationController.runChecks);
router.get("/push/public-key", notificationController.pushPublicKey);
router.post("/push/subscribe", notificationController.pushSubscribe);
router.delete("/push/subscribe", notificationController.pushUnsubscribe);
router.post("/push/test", notificationController.pushTest);
router.patch("/read-all", notificationController.markAllAsRead);
router.patch("/:id/read", validateObjectId("id"), notificationController.markAsRead);

module.exports = router;
