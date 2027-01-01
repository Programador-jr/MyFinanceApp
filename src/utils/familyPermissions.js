/**
 * What each family role may do. Everyone sees the family's finances; the roles differ in who
 * shapes the shared plan and who runs the family itself.
 *
 *  Titular (owner)  - everything, plus the family itself: name, roles, handing it over.
 *  Administrador    - runs the shared plan: bills, cards, budgets, categories, recurring income,
 *                     savings boxes and patrimony; edits anyone's transactions; invites and
 *                     removes members.
 *  Membro           - records their own transactions (edits and deletes only those), pays bills
 *                     and card invoices, moves money in savings boxes, connects their own banks.
 */
const ROLE_LABELS = {
  owner: "Titular",
  admin: "Administrador",
  member: "Membro",
};

const PERMISSIONS = {
  "transactions.editAny": ["owner", "admin"],
  "plan.manage": ["owner", "admin"],
  "boxes.manage": ["owner", "admin"],
  "patrimony.manage": ["owner", "admin"],
  "family.members": ["owner", "admin"],
  "family.settings": ["owner"],
  "family.roles": ["owner"],
};

const DENIED_MESSAGES = {
  "transactions.editAny": "Membros só podem alterar os lançamentos que eles mesmos registraram.",
  "plan.manage": "Só o titular ou um administrador pode criar, editar ou excluir contas, cartões, orçamentos e categorias.",
  "boxes.manage": "Só o titular ou um administrador pode criar, editar ou excluir caixinhas.",
  "patrimony.manage": "Só o titular ou um administrador pode alterar o patrimônio da família.",
  "family.members": "Só o titular ou um administrador pode gerenciar os membros.",
  "family.settings": "Só o titular pode alterar as configurações da família.",
  "family.roles": "Só o titular pode mudar os papéis da família.",
};

function normalizeRole(role) {
  const value = String(role || "").trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(ROLE_LABELS, value) ? value : "member";
}

function can(role, permission) {
  const allowed = PERMISSIONS[permission];
  if (!allowed) return false;
  return allowed.includes(normalizeRole(role));
}

function permissionsFor(role) {
  return Object.keys(PERMISSIONS).reduce((acc, key) => {
    acc[key] = can(role, key);
    return acc;
  }, {});
}

function deniedMessage(permission) {
  return DENIED_MESSAGES[permission] || "Seu papel na família não permite esta ação.";
}

/** A member may only change a transaction they recorded themselves. */
function canTouchTransaction(req, transaction) {
  if (can(req.familyRole, "transactions.editAny")) return true;
  return String(transaction?.userId || "") === String(req.userId || "");
}

module.exports = {
  ROLE_LABELS,
  PERMISSIONS,
  can,
  permissionsFor,
  deniedMessage,
  canTouchTransaction,
  normalizeRole,
};
