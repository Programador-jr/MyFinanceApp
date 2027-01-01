const router = require("express").Router();
const controller = require("../controllers/family.controller");
const auth = require("../middlewares/auth.middleware");
const isOwner = require("../middlewares/isFamilyOwner.middleware");
const validateObjectId = require("../middlewares/validateObjectId.middleware");
const requirePermission = require("../middlewares/requirePermission.middleware");
const { validateBody } = require("../middlewares/validate.middleware");
const {
  joinFamilySchema,
  updateFamilyNameSchema,
  updateMemberRoleSchema,
  transferOwnershipSchema,
} = require("../validators/schemas");

router.post("/join", auth, validateBody(joinFamilySchema), controller.joinFamily);
router.post("/invite-code", auth, isOwner, controller.regenerateInviteCode);
router.get("/invite-code", auth, requirePermission("family.members"), controller.getInviteCode);
router.patch("/invite-code", auth, isOwner, controller.regenerateInviteCode);
router.get("/", auth, controller.getFamily);
router.patch("/name", auth, requirePermission("family.settings"), validateBody(updateFamilyNameSchema), controller.updateFamilyName);
router.patch(
  "/members/:memberId/role",
  auth,
  validateObjectId("memberId"),
  validateBody(updateMemberRoleSchema),
  controller.updateMemberRole
);
router.delete("/members/:memberId", auth, validateObjectId("memberId"), controller.removeMember);
router.post("/leave", auth, controller.leaveFamily);
router.patch("/owner", auth, validateBody(transferOwnershipSchema), controller.transferOwnership);

module.exports = router;
