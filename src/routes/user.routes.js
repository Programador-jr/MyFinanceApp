const router = require("express").Router();
const auth = require("../middlewares/auth.middleware");
const upload = require("../middlewares/uploadAvatar.middleware");
const { validateBody } = require("../middlewares/validate.middleware");
const {
  updateMeSchema,
  changePasswordSchema,
  deleteMeSchema,
} = require("../validators/schemas");
const controller = require("../controllers/user.controller");

router.get("/me", auth, controller.getMe);
router.get("/avatars/:userId/:file", controller.serveAvatar);
router.patch("/me/avatar", auth, upload.single("avatar"), controller.uploadAvatar);
router.patch("/me", auth, validateBody(updateMeSchema), controller.updateMe);
router.patch("/me/password", auth, validateBody(changePasswordSchema), controller.changePassword);
router.delete("/me", auth, validateBody(deleteMeSchema), controller.deleteMe);

module.exports = router;
