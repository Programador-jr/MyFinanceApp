const crypto = require("crypto");
const Family = require("../models/Family");
const { permissionsFor } = require("../utils/familyPermissions");
const User = require("../models/User");
const r2Service = require("../services/r2.service");
const { isValidObjectId } = require("../utils/dates");
const { signAuthToken } = require("../utils/security");

function normalizeRoleValue(value) {
  const role = String(value || "").trim().toLowerCase();
  return ["owner", "admin", "member"].includes(role) ? role : "";
}

function getOwnerId(family) {
  return String(family?.ownerId?._id || family?.ownerId || "");
}

function resolveFamilyRole(user, family) {
  if (!user || !family) return "member";

  const ownerId = getOwnerId(family);
  const userId = String(user._id || user.id || "");
  if (userId && userId === ownerId) return "owner";

  const stored = normalizeRoleValue(user.familyRole);
  if (stored === "admin") return "admin";
  return "member";
}

function toFamilyPayload(family) {
  if (!family) return null;

  const owner = family.ownerId || null;

  return {
    id: family._id,
    name: family.name,
    createdAt: family.createdAt,
    ownerId: owner
      ? {
          id: owner._id || owner.id || owner,
          name: owner.name || "",
          email: owner.email || "",
        }
      : null,
  };
}

function toMemberPayload(member, family) {
  const role = resolveFamilyRole(member, family);

  return {
    id: member._id,
    name: member.name,
    email: member.email,
    createdAt: member.createdAt,
    avatarUrl: r2Service.toServableAvatarUrl(member.avatarUrl) || null,
    familyRole: role,
    isOwner: role === "owner",
  };
}

function sortMembers(members) {
  const roleOrder = { owner: 0, admin: 1, member: 2 };

  return [...members].sort((a, b) => {
    const roleA = roleOrder[a.familyRole] ?? 99;
    const roleB = roleOrder[b.familyRole] ?? 99;
    if (roleA !== roleB) return roleA - roleB;

    const dateA = new Date(a.createdAt || 0).getTime();
    const dateB = new Date(b.createdAt || 0).getTime();
    if (dateA !== dateB) return dateA - dateB;

    return String(a.name || "").localeCompare(String(b.name || ""));
  });
}

function getPermissions(role) {
  const isOwner = role === "owner";
  const isAdmin = role === "admin";

  return {
    ...permissionsFor(role),
    canManageFamily: isOwner,
    canManageMembers: isOwner || isAdmin,
    canAssignAdmin: isOwner,
    canTransferOwnership: isOwner,
    canLeaveFamily: !isOwner,
  };
}

async function loadActorAndFamily(userId) {
  const actor = await User.findById(userId);
  if (!actor) {
    return { error: { code: 404, message: "Usuário não encontrado" } };
  }

  if (!actor.familyId) {
    return { actor, family: null };
  }

  const family = await Family.findById(actor.familyId).populate("ownerId", "name email");
  if (!family) {
    actor.familyId = null;
    actor.familyRole = "member";
    await actor.save();
    return { actor, family: null };
  }

  const actorRole = resolveFamilyRole(actor, family);
  if (actor.familyRole !== actorRole) {
    actor.familyRole = actorRole;
    await actor.save();
  }

  return { actor, family, actorRole };
}

async function loadMemberFromFamily(familyId, memberId) {
  return User.findOne(
    { _id: memberId, familyId },
    "name email createdAt familyId familyRole"
  );
}

exports.joinFamily = async (req, res, next) => {
  try {
    const code = String(req.body?.code || "").trim().toUpperCase();
    const userId = req.userId;

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ error: "Usuário não encontrado" });
    }

    if (user.familyId) {
      const currentFamily = await Family.exists({ _id: user.familyId });
      if (currentFamily) {
        return res.status(400).json({ error: "Usuário já pertence a uma família" });
      }

      user.familyId = null;
      user.familyRole = "member";
      await user.save();
    }

    const family = await Family.findOne({ inviteCode: code });
    if (!family) {
      return res.status(400).json({ error: "Código inválido" });
    }

    user.familyId = family._id;
    user.familyRole = "member";
    await user.save();

    const token = signAuthToken(user, "member");

    return res.json({
      message: "Entrou na família com sucesso",
      familyId: family._id,
      familyRole: "member",
      token,
    });
  } catch (err) {
    return next(err);
  }
};

exports.getFamily = async (req, res, next) => {
  try {
    const loaded = await loadActorAndFamily(req.userId);
    if (loaded.error) {
      return res.status(loaded.error.code).json({ error: loaded.error.message });
    }

    const { family, actorRole = "member" } = loaded;
    if (!family) {
      return res.status(404).json({ error: "Família não encontrada" });
    }

    const membersDocs = await User.find(
      { familyId: family._id },
      "name email createdAt familyRole avatarUrl"
    );

    const members = sortMembers(
      membersDocs.map((member) => toMemberPayload(member, family))
    );

    return res.json({
      family: toFamilyPayload(family),
      members,
      currentUserRole: actorRole,
      permissions: getPermissions(actorRole),
    });
  } catch (err) {
    return next(err);
  }
};

exports.getInviteCode = async (req, res, next) => {
  try {
    // Owner and admins may share the invite code (only the owner regenerates it)
    const family = req.family || (req.familyId ? await Family.findById(req.familyId).select("inviteCode") : null);
    if (!family) return res.status(404).json({ error: "Família não encontrada" });
    return res.json({ inviteCode: family.inviteCode });
  } catch (err) {
    return next(err);
  }
};

exports.regenerateInviteCode = async (req, res, next) => {
  try {
    req.family.inviteCode = crypto
      .randomBytes(4)
      .toString("hex")
      .toUpperCase();

    await req.family.save();

    return res.json({
      message: "Código regenerado",
      inviteCode: req.family.inviteCode,
    });
  } catch (err) {
    return next(err);
  }
};

exports.updateFamilyName = async (req, res, next) => {
  try {
    const loaded = await loadActorAndFamily(req.userId);
    if (loaded.error) {
      return res.status(loaded.error.code).json({ error: loaded.error.message });
    }

    const { family, actorRole = "member" } = loaded;
    if (!family) {
      return res.status(404).json({ error: "Família não encontrada" });
    }

    if (!["owner", "admin"].includes(actorRole)) {
      return res.status(403).json({ error: "Apenas owner ou admin pode alterar o nome da família" });
    }

    family.name = req.body.name;
    await family.save();

    return res.json({
      message: "Nome da família atualizado",
      family: toFamilyPayload(family),
    });
  } catch (err) {
    return next(err);
  }
};

exports.updateMemberRole = async (req, res, next) => {
  try {
    const loaded = await loadActorAndFamily(req.userId);
    if (loaded.error) {
      return res.status(loaded.error.code).json({ error: loaded.error.message });
    }

    const { actor, family, actorRole = "member" } = loaded;
    if (!family) {
      return res.status(404).json({ error: "Família não encontrada" });
    }

    if (actorRole !== "owner") {
      return res.status(403).json({ error: "Apenas o owner pode alterar papéis de membros" });
    }

    const memberId = String(req.params?.memberId || "").trim();
    const desiredRole = req.body.role;

    if (!memberId || !isValidObjectId(memberId)) {
      return res.status(400).json({ error: "Membro inválido" });
    }

    const member = await loadMemberFromFamily(family._id, memberId);
    if (!member) {
      return res.status(404).json({ error: "Membro não encontrado na família" });
    }

    if (String(member._id) === String(actor._id)) {
      return res.status(400).json({ error: "Não é possível alterar o próprio papel" });
    }

    const memberRole = resolveFamilyRole(member, family);
    if (memberRole === "owner") {
      return res.status(400).json({ error: "Não é possível alterar o papel do owner" });
    }

    member.familyRole = desiredRole;
    await member.save();

    return res.json({
      message: desiredRole === "admin" ? "Membro promovido para admin" : "Membro definido como membro comum",
      member: toMemberPayload(member, family),
    });
  } catch (err) {
    return next(err);
  }
};

exports.removeMember = async (req, res, next) => {
  try {
    const loaded = await loadActorAndFamily(req.userId);
    if (loaded.error) {
      return res.status(loaded.error.code).json({ error: loaded.error.message });
    }

    const { actor, family, actorRole = "member" } = loaded;
    if (!family) {
      return res.status(404).json({ error: "Família não encontrada" });
    }

    if (!["owner", "admin"].includes(actorRole)) {
      return res.status(403).json({ error: "Apenas owner ou admin pode remover membros" });
    }

    const memberId = String(req.params?.memberId || "").trim();
    if (!memberId || !isValidObjectId(memberId)) {
      return res.status(400).json({ error: "Membro inválido" });
    }

    const member = await loadMemberFromFamily(family._id, memberId);
    if (!member) {
      return res.status(404).json({ error: "Membro não encontrado na família" });
    }

    if (String(member._id) === String(actor._id)) {
      return res.status(400).json({ error: "Use a rota de sair da família para remover sua própria conta" });
    }

    const memberRole = resolveFamilyRole(member, family);
    if (memberRole === "owner") {
      return res.status(400).json({ error: "Não é possível remover o owner da família" });
    }

    if (actorRole === "admin" && memberRole !== "member") {
      return res.status(403).json({ error: "Admin não pode remover outro admin" });
    }

    member.familyId = null;
    member.familyRole = "member";
    await member.save();

    return res.json({
      message: "Membro removido da família",
      member: {
        id: member._id,
        name: member.name,
      },
    });
  } catch (err) {
    return next(err);
  }
};

exports.leaveFamily = async (req, res, next) => {
  try {
    const loaded = await loadActorAndFamily(req.userId);
    if (loaded.error) {
      return res.status(loaded.error.code).json({ error: loaded.error.message });
    }

    const { actor, family, actorRole = "member" } = loaded;
    if (!family) {
      return res.status(404).json({ error: "Família não encontrada" });
    }

    if (actorRole === "owner") {
      return res.status(400).json({
        error: "Owner não pode sair da família sem antes transferir ownership",
      });
    }

    actor.familyId = null;
    actor.familyRole = "member";
    await actor.save();

    const token = signAuthToken(actor, "member");

    return res.json({
      message: "Você saiu da família com sucesso",
      token,
    });
  } catch (err) {
    return next(err);
  }
};

exports.transferOwnership = async (req, res, next) => {
  try {
    const loaded = await loadActorAndFamily(req.userId);
    if (loaded.error) {
      return res.status(loaded.error.code).json({ error: loaded.error.message });
    }

    const { actor, family, actorRole = "member" } = loaded;
    if (!family) {
      return res.status(404).json({ error: "Família não encontrada" });
    }

    if (actorRole !== "owner") {
      return res.status(403).json({ error: "Apenas owner pode transferir ownership" });
    }

    const targetMemberId = String(req.body?.memberId || "").trim();
    if (targetMemberId === String(actor._id)) {
      return res.status(400).json({ error: "Escolha outro membro para transferir ownership" });
    }

    const target = await loadMemberFromFamily(family._id, targetMemberId);
    if (!target) {
      return res.status(404).json({ error: "Membro não encontrado na família" });
    }

    family.ownerId = target._id;
    await family.save();

    actor.familyRole = "admin";
    target.familyRole = "owner";

    await Promise.all([actor.save(), target.save()]);

    const refreshedFamily = await Family.findById(family._id).populate("ownerId", "name email");
    const token = signAuthToken(actor, "admin");

    return res.json({
      message: "Ownership transferido com sucesso",
      family: toFamilyPayload(refreshedFamily),
      previousOwner: { id: actor._id, name: actor.name },
      newOwner: { id: target._id, name: target.name },
      token,
    });
  } catch (err) {
    return next(err);
  }
};
