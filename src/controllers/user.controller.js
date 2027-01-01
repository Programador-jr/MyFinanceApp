const bcrypt = require("bcrypt");
const User = require("../models/User");
const Family = require("../models/Family");
const Box = require("../models/Box");
const BoxTransaction = require("../models/BoxTransaction");
const Category = require("../models/Category");
const Transaction = require("../models/Transaction");
const Account = require("../models/Account");
const Budget = require("../models/Budget");
const CreditCard = require("../models/CreditCard");
const CardPurchase = require("../models/CardPurchase");
const CardInvoicePayment = require("../models/CardInvoicePayment");
const RecurringIncome = require("../models/RecurringIncome");
const BankConnection = require("../models/BankConnection");
const OpenFinanceTransaction = require("../models/OpenFinanceTransaction");
const Notification = require("../models/Notification");
const uploadAvatar = require("../middlewares/uploadAvatar.middleware");
const r2Service = require("../services/r2.service");
const mailService = require("../services/mail.service");
const { signAuthToken } = require("../utils/security");

function toSafeUser(userDoc) {
  if (!userDoc) return null;

  return {
    id: userDoc._id,
    name: userDoc.name,
    email: userDoc.email,
    familyId: userDoc.familyId,
    familyRole: userDoc.familyRole || "member",
    emailVerified: !!userDoc.emailVerified,
    avatarUrl: r2Service.toServableAvatarUrl(userDoc.avatarUrl) || null,
    googleLinked: Boolean(userDoc.googleId),
    createdAt: userDoc.createdAt,
  };
}

function escapeMailHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

async function sendMailSafe({ to, subject, html }) {
  if (!to || !process.env.MAIL_USER || !process.env.MAIL_PASS) return false;
  try {
    await mailService.sendMail({ to, subject, html });
    return true;
  } catch (err) {
    console.warn("MAIL WARNING:", err?.message || err);
    return false;
  }
}

async function deleteAvatarSafe(url) {
  if (!url || typeof url !== "string") return;
  try {
    const deletedFromR2 = await r2Service.deleteObjectByUrl(url);
    if (deletedFromR2) return;
  } catch (err) {
    console.warn("R2 DELETE WARNING:", err?.message || err);
  }
}

exports.getMe = async (req, res, next) => {
  try {
    const user = await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({ error: "Usuário não encontrado" });
    }

    return res.json({ user: toSafeUser(user) });
  } catch (err) {
    return next(err);
  }
};

exports.uploadAvatar = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "Arquivo avatar ausente" });
    }

    const mime = String(req.file.mimetype || "").toLowerCase();
    const ext = uploadAvatar.ALLOWED_MIME_TYPES.get(mime);
    if (!ext) {
      return res.status(400).json({ error: "Formato inválido. Envie apenas JPG, PNG ou WEBP." });
    }

    if (!r2Service.isR2Configured()) {
      return res.status(503).json({
        error: "O envio de fotos está indisponível no momento. Tente novamente mais tarde.",
      });
    }

    const existingUser = await User.findById(req.userId).select("avatarUrl").lean();
    if (!existingUser) {
      return res.status(404).json({ error: "Usuário não encontrado" });
    }

    const uploaded = await r2Service.uploadAvatarBuffer({
      buffer: req.file.buffer,
      contentType: mime,
      userId: req.userId,
      ext,
    });

    const user = await User.findByIdAndUpdate(
      req.userId,
      { avatarUrl: uploaded.url },
      { returnDocument: "after" }
    );

    if (existingUser.avatarUrl && existingUser.avatarUrl !== uploaded.url) {
      await deleteAvatarSafe(existingUser.avatarUrl);
    }

    const safeUser = toSafeUser(user);
    return res.json({ avatarUrl: safeUser.avatarUrl, user: safeUser });
  } catch (err) {
    return next(err);
  }
};

exports.serveAvatar = async (req, res, next) => {
  try {
    const key = `avatars/${req.params.userId}/${req.params.file}`;
    const object = await r2Service.getAvatarObject(key);
    if (!object?.Body) {
      return res.status(404).end();
    }

    res.set("Content-Type", object.ContentType || "image/webp");
    if (object.ContentLength) res.set("Content-Length", String(object.ContentLength));
    res.set("Cache-Control", "public, max-age=31536000, immutable");
    res.set("Cross-Origin-Resource-Policy", "cross-origin");

    const body = object.Body;
    if (typeof body.pipe === "function") {
      body.on("error", next);
      return body.pipe(res);
    }
    const bytes = await body.transformToByteArray();
    return res.end(Buffer.from(bytes));
  } catch (err) {
    return next(err);
  }
};

exports.updateMe = async (req, res, next) => {
  try {
    const name = String(req.body?.name || "").trim();

    const user = await User.findByIdAndUpdate(
      req.userId,
      { name },
      { returnDocument: "after", runValidators: true }
    );

    if (!user) {
      return res.status(404).json({ error: "Usuário não encontrado" });
    }

    return res.json({ user: toSafeUser(user) });
  } catch (err) {
    return next(err);
  }
};

exports.changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (currentPassword === newPassword) {
      return res.status(400).json({ error: "Nova senha deve ser diferente da atual" });
    }

    const user = await User.findById(req.userId).select("+password");
    if (!user) {
      return res.status(404).json({ error: "Usuário não encontrado" });
    }

    if (!user.password) {
      return res.status(400).json({
        error: "Sua conta foi criada com o Google e ainda não possui senha local. Use 'Recuperar senha' na tela de login para criar uma.",
      });
    }

    const validCurrent = await bcrypt.compare(currentPassword, user.password || "");
    if (!validCurrent) {
      return res.status(400).json({ error: "Senha atual incorreta" });
    }

    user.password = await bcrypt.hash(newPassword, 10);
    user.tokenVersion = Number(user.tokenVersion || 0) + 1;
    user.resetPasswordToken = null;
    user.resetPasswordExpires = null;
    await user.save();

    const token = signAuthToken(user, user.familyRole);

    return res.json({
      message: "Senha atualizada com sucesso",
      token,
    });
  } catch (err) {
    return next(err);
  }
};

exports.deleteMe = async (req, res, next) => {
  try {
    const password = String(req.body?.password || "");

    const user = await User.findById(req.userId).select("+password");
    if (!user) {
      return res.status(404).json({ error: "Usuário não encontrado" });
    }

    const validPassword = user.password
      ? await bcrypt.compare(password, user.password)
      : password.trim().toLowerCase() === String(user.email || "").trim().toLowerCase();
    if (!validPassword) {
      return res.status(400).json({
        error: user.password
          ? "Senha incorreta"
          : "Para confirmar a exclusão desta conta Google, digite seu e-mail no campo de confirmação.",
      });
    }

    const avatarToDelete = user.avatarUrl;
    const familyId = user.familyId;

    if (!familyId) {
      await Promise.all([
        Notification.deleteMany({ userId: user._id }),
        user.deleteOne(),
      ]);
      await deleteAvatarSafe(avatarToDelete);
      return res.json({ message: "Conta excluída com sucesso" });
    }

    const family = await Family.findById(familyId);
    if (!family) {
      await Promise.all([
        Notification.deleteMany({ userId: user._id }),
        user.deleteOne(),
      ]);
      await deleteAvatarSafe(avatarToDelete);
      return res.json({ message: "Conta excluída com sucesso" });
    }

    const isOwner = String(family.ownerId) === String(user._id);

    if (isOwner) {
      const otherMembers = await User.find({
        familyId: family._id,
        _id: { $ne: user._id },
      })
        .select("_id name email familyRole")
        .sort({ createdAt: 1 });

      if (otherMembers.length === 0) {
        await Promise.all([
          Transaction.deleteMany({ familyId: family._id }),
          BoxTransaction.deleteMany({ familyId: family._id }),
          Box.deleteMany({ familyId: family._id }),
          Category.deleteMany({ familyId: family._id }),
          Account.deleteMany({ familyId: family._id }),
          Budget.deleteMany({ familyId: family._id }),
          CreditCard.deleteMany({ familyId: family._id }),
          CardPurchase.deleteMany({ familyId: family._id }),
          CardInvoicePayment.deleteMany({ familyId: family._id }),
          RecurringIncome.deleteMany({ familyId: family._id }),
          BankConnection.deleteMany({ familyId: family._id }),
          OpenFinanceTransaction.deleteMany({ familyId: family._id }),
          Notification.deleteMany({ familyId: family._id }),
          User.deleteMany({ familyId: family._id }),
        ]);

        await family.deleteOne();
        await deleteAvatarSafe(avatarToDelete);
        return res.json({ message: "Conta e dados da família excluídos com sucesso" });
      }

      let successor = null;
      if (otherMembers.length === 1) {
        successor = otherMembers[0];
      } else {
        const requestedNewOwnerId = String(req.body?.newOwnerId || "").trim();
        successor = otherMembers.find((m) => String(m._id) === requestedNewOwnerId) || null;
        if (!successor) {
          return res.status(400).json({
            error: "Escolha qual membro será o novo administrador da família antes de excluir sua conta.",
            requiresSuccessor: true,
          });
        }
      }

      const previousOwnerName = user.name || "O administrador anterior";
      const familyName = family.name || "Família";

      await Promise.all([
        User.updateOne({ _id: successor._id }, { $set: { familyRole: "owner" } }),
        Family.updateOne({ _id: family._id }, { $set: { ownerId: successor._id } }),
      ]);

      const notificationsToCreate = [
        {
          userId: successor._id,
          familyId: family._id,
          type: "family_ownership_transferred",
          title: "Você agora administra a família",
          message: `${previousOwnerName} excluiu a própria conta. A administração e todos os dados financeiros de "${familyName}" foram transferidos para você.`,
          meta: {
            familyId: String(family._id),
            previousOwnerName,
            newOwnerId: String(successor._id),
          },
        },
        ...otherMembers
          .filter((m) => String(m._id) !== String(successor._id))
          .map((m) => ({
            userId: m._id,
            familyId: family._id,
            type: "family_owner_deleted",
            title: "Novo administrador na família",
            message: `${previousOwnerName} excluiu a conta e escolheu ${successor.name || successor.email} como novo administrador de "${familyName}".`,
            meta: {
              familyId: String(family._id),
              previousOwnerName,
              newOwnerId: String(successor._id),
              newOwnerName: successor.name || successor.email,
            },
          })),
      ];

      await Promise.all([
        Notification.insertMany(notificationsToCreate),
        Notification.deleteMany({ userId: user._id }),
        user.deleteOne(),
      ]);

      await deleteAvatarSafe(avatarToDelete);

      await Promise.allSettled([
        sendMailSafe({
          to: successor.email,
          subject: `MyFinance: Você agora administra "${familyName}"`,
          html: `
            <p>Olá, <strong>${escapeMailHtml(successor.name || "membro")}</strong>.</p>
            <p><strong>${escapeMailHtml(previousOwnerName)}</strong> excluiu a própria conta no MyFinance.</p>
            <p>A administração da família <strong>${escapeMailHtml(familyName)}</strong> e todos os dados vinculados foram transferidos para você.</p>
          `,
        }),
        ...otherMembers
          .filter((m) => String(m._id) !== String(successor._id))
          .map((m) =>
            sendMailSafe({
              to: m.email,
              subject: `MyFinance: Mudança de administrador em "${familyName}"`,
              html: `
                <p>Olá, <strong>${escapeMailHtml(m.name || "membro")}</strong>.</p>
                <p><strong>${escapeMailHtml(previousOwnerName)}</strong> excluiu a própria conta e definiu <strong>${escapeMailHtml(successor.name || successor.email)}</strong> como novo administrador da família <strong>${escapeMailHtml(familyName)}</strong>.</p>
              `,
            })
          ),
      ]);

      return res.json({
        ok: true,
        message: "Conta excluída e administração transferida com sucesso.",
        transferredTo: {
          id: successor._id,
          name: successor.name,
          email: successor.email,
        },
      });
    }

    await Promise.all([
      Notification.deleteMany({ userId: user._id }),
      user.deleteOne(),
    ]);
    await deleteAvatarSafe(avatarToDelete);
    return res.json({ message: "Conta excluída com sucesso" });
  } catch (err) {
    return next(err);
  }
};
