const { can, deniedMessage } = require("../utils/familyPermissions");

/** Blocks the route unless the user's family role grants the permission. */
module.exports = function requirePermission(permission) {
  return (req, res, next) => {
    if (can(req.familyRole, permission)) return next();
    return res.status(403).json({ error: deniedMessage(permission), code: "ROLE_FORBIDDEN", permission });
  };
};
