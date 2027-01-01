const bcrypt = require("bcrypt");
const crypto = require("crypto");

const User = require("../models/User");
const Family = require("../models/Family");
const Box = require("../models/Box");

const { sendMail } = require("../services/mail.service");
const r2Service = require("../services/r2.service");
const googleAuthService = require("../services/googleAuth.service");
const {
  buildVerificationEmail,
  buildResetPasswordEmail,
} = require("../services/mail-template.service");
const {
  hashToken,
  normalizeEmail,
  signAuthToken,
} = require("../utils/security");

function resolveFrontUrl(req) {
  const configured = String(process.env.FRONT_URL || "").trim().replace(/\/+$/, "");
  if (configured) return configured;
  const host = req?.get?.("host");
  if (host) return `${req.protocol || "http"}://${host}`;
  return "http://localhost:5000";
}

async function sendMailSafe(payload) {
  if (!process.env.MAIL_USER || !process.env.MAIL_PASS) {
    return false;
  }

  try {
    await sendMail(payload);
    return true;
  } catch (err) {
    console.error("MAIL SEND WARNING:", err?.message || err);
    return false;
  }
}

async function resolveAndPersistFamilyRole(user) {
  const current = String(user?.familyRole || "").trim().toLowerCase();

  if (!user?.familyId) {
    if (user.familyRole !== "member") {
      user.familyRole = "member";
      await user.save();
    }
    return "member";
  }

  const family = await Family.findById(user.familyId).select("ownerId");
  const isOwner = family && String(family.ownerId) === String(user._id);
  const resolved = isOwner
    ? "owner"
    : current === "admin"
      ? "admin"
      : "member";

  if (user.familyRole !== resolved) {
    user.familyRole = resolved;
    await user.save();
  }
  return resolved;
}

exports.register = async (req, res, next) => {
  try {
    const { name, password, inviteCode } = req.body;
    const email = normalizeEmail(req.body.email);
    const normalizedInviteCode = String(inviteCode || "").trim().toUpperCase();

    const exists = await User.findOne({ email }).select("_id").lean();
    if (exists) {
      return res.status(400).json({ error: "Email já cadastrado" });
    }

    let family = null;
    if (normalizedInviteCode) {
      family = await Family.findOne({ inviteCode: normalizedInviteCode });
      if (!family) {
        return res.status(400).json({ error: "Código de convite inválido" });
      }
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const rawVerificationToken = crypto.randomBytes(32).toString("hex");
    const hashedVerificationToken = hashToken(rawVerificationToken);

    const user = await User.create({
      name,
      email,
      password: hashedPassword,
      familyRole: "member",
      emailVerificationToken: hashedVerificationToken,
      emailVerificationExpires: new Date(Date.now() + 1000 * 60 * 60),
    });

    if (!normalizedInviteCode) {
      const newInviteCode = crypto.randomBytes(4).toString("hex").toUpperCase();

      family = await Family.create({
        name: `Família ${name}`,
        ownerId: user._id,
        inviteCode: newInviteCode,
      });

      await Box.create({
        familyId: family._id,
        name: "Reserva de Emergência",
        isEmergency: true,
      });
    }

    user.familyId = family._id;
    user.familyRole = normalizedInviteCode ? "member" : "owner";
    await user.save();

    const link = `${resolveFrontUrl(req)}/verify-email.html?token=${encodeURIComponent(rawVerificationToken)}`;

    await sendMailSafe({
      to: email,
      subject: "Confirme seu cadastro no MyFinance",
      html: buildVerificationEmail({ name, link }),
    });

    return res.status(201).json({
      message: "Cadastro realizado. Verifique seu email.",
      familyId: family._id,
    });
  } catch (err) {
    return next(err);
  }
};

exports.login = async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body.email);
    const password = String(req.body.password || "");

    const user = await User.findOne({ email }).select("+password");
    if (!user) {
      return res.status(400).json({ error: "Email ou senha inválidos" });
    }

    if (!user.password) {
      return res.status(400).json({
        error: "Esta conta usa login com Google. Entre pelo botão do Google ou use 'Recuperar senha' para definir uma senha.",
      });
    }

    const valid = await bcrypt.compare(password, user.password || "");
    if (!valid) {
      return res.status(400).json({ error: "Email ou senha inválidos" });
    }

    const familyRole = await resolveAndPersistFamilyRole(user);
    const token = signAuthToken(user, familyRole);

    const safeUser = {
      id: user._id,
      name: user.name,
      email: user.email,
      familyId: user.familyId,
      familyRole,
      emailVerified: !!user.emailVerified,
      avatarUrl: r2Service.toServableAvatarUrl(user.avatarUrl) || null,
      googleLinked: Boolean(user.googleId),
    };

    return res.json({ token, user: safeUser });
  } catch (err) {
    return next(err);
  }
};

exports.googleLogin = async (req, res, next) => {
  try {
    if (!googleAuthService.isGoogleAuthConfigured()) {
      return res.status(503).json({
        error: "O acesso com Google não está configurado neste servidor.",
      });
    }

    const { credential, accessToken, inviteCode } = req.body;
    const normalizedInviteCode = String(inviteCode || "").trim().toUpperCase();

    let googleProfile;
    try {
      googleProfile = credential
        ? await googleAuthService.verifyGoogleIdToken(credential)
        : await googleAuthService.verifyGoogleAccessToken(accessToken);
    } catch (verifyErr) {
      const status = verifyErr?.statusCode || 401;
      return res.status(status).json({
        error: verifyErr?.message || "Não foi possível validar sua conta do Google. Tente novamente.",
      });
    }

    const email = normalizeEmail(googleProfile.email);
    let user = await User.findOne({ googleId: googleProfile.sub });
    if (!user) {
      user = await User.findOne({ email });
    }

    let isNewUser = false;

    if (user) {
      if (user.googleId && user.googleId !== googleProfile.sub) {
        return res.status(409).json({
          error: "Este e-mail já está vinculado a outra conta Google.",
        });
      }

      let changed = false;
      if (!user.googleId) {
        user.googleId = googleProfile.sub;
        changed = true;
      }
      if (!user.emailVerified) {
        user.emailVerified = true;
        user.emailVerificationToken = null;
        user.emailVerificationExpires = null;
        changed = true;
      }
      if (!user.avatarUrl && googleProfile.picture) {
        user.avatarUrl = googleProfile.picture;
        changed = true;
      }

      if (changed) {
        await user.save();
      }
    } else {
      isNewUser = true;

      let family = null;
      if (normalizedInviteCode) {
        family = await Family.findOne({ inviteCode: normalizedInviteCode });
        if (!family) {
          return res.status(400).json({ error: "Código de convite inválido" });
        }
      }

      const emailFallbackName = email.split("@")[0].replace(/[._-]+/g, " ").trim() || "Usuário";
      const displayName = (googleProfile.name || googleProfile.givenName || emailFallbackName)
        .trim()
        .slice(0, 60);
      const safeName = displayName.length >= 2 ? displayName : "Usuário";

      user = await User.create({
        name: safeName,
        email,
        googleId: googleProfile.sub,
        emailVerified: true,
        avatarUrl: googleProfile.picture || null,
        familyRole: normalizedInviteCode ? "member" : "owner",
      });

      if (!normalizedInviteCode) {
        const newInviteCode = crypto.randomBytes(4).toString("hex").toUpperCase();

        family = await Family.create({
          name: `Família ${safeName}`,
          ownerId: user._id,
          inviteCode: newInviteCode,
        });

        await Box.create({
          familyId: family._id,
          name: "Reserva de Emergência",
          isEmergency: true,
        });
      }

      user.familyId = family._id;
      user.familyRole = normalizedInviteCode ? "member" : "owner";
      await user.save();
    }

    const familyRole = await resolveAndPersistFamilyRole(user);
    const token = signAuthToken(user, familyRole);

    const safeUser = {
      id: user._id,
      name: user.name,
      email: user.email,
      familyId: user.familyId,
      familyRole,
      emailVerified: !!user.emailVerified,
      avatarUrl: r2Service.toServableAvatarUrl(user.avatarUrl) || null,
      googleLinked: Boolean(user.googleId),
    };

    return res.json({ token, user: safeUser, isNewUser });
  } catch (err) {
    return next(err);
  }
};

exports.devDemoLogin = async (req, res, next) => {
  try {
    const { DEV_DEMO_CREDENTIALS, isDevDemoEnabled, seedDevDemoData } = require("../utils/devDemoSeed");
    if (!isDevDemoEnabled()) {
      return res.status(404).json({ error: "Rota da API não encontrada" });
    }

    await seedDevDemoData();
    const roleKey = String(req.body?.profile || "owner").trim().toLowerCase() === "member" ? "member" : "owner";
    const email = normalizeEmail(DEV_DEMO_CREDENTIALS[roleKey].email);

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ error: "Perfil de teste indisponível" });
    }

    const familyRole = await resolveAndPersistFamilyRole(user);
    const token = signAuthToken(user, familyRole);

    return res.json({
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        familyId: user.familyId,
        familyRole,
        emailVerified: !!user.emailVerified,
        avatarUrl: r2Service.toServableAvatarUrl(user.avatarUrl) || null,
      },
    });
  } catch (err) {
    return next(err);
  }
};

exports.verifyEmail = async (req, res, next) => {
  try {
    const rawToken = String(req.validatedQuery?.token || req.query?.token || "").trim();
    if (!rawToken) {
      return res.status(400).json({ error: "Este link expirou ou não é mais válido. Peça um novo." });
    }

    const hashed = hashToken(rawToken);

    const user = await User.findOne({
      emailVerificationToken: { $in: [hashed, rawToken] },
      emailVerificationExpires: { $gt: new Date() },
    }).select("+emailVerificationToken");

    if (!user) {
      return res.status(400).json({ error: "Este link expirou ou não é mais válido. Peça um novo." });
    }

    user.emailVerified = true;
    user.emailVerificationToken = null;
    user.emailVerificationExpires = null;
    await user.save();

    return res.json({ message: "Email verificado com sucesso" });
  } catch (err) {
    return next(err);
  }
};

exports.forgotPassword = async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body.email);
    const genericMessage = "Se o email estiver cadastrado, enviaremos as instruções de redefinição.";

    const user = await User.findOne({ email });
    if (!user) {
      return res.json({ message: genericMessage });
    }

    const rawToken = crypto.randomBytes(32).toString("hex");
    user.resetPasswordToken = hashToken(rawToken);
    user.resetPasswordExpires = new Date(Date.now() + 1000 * 60 * 30);
    await user.save();

    const link = `${resolveFrontUrl(req)}/reset-password.html?token=${encodeURIComponent(rawToken)}`;

    await sendMailSafe({
      to: user.email,
      subject: "Redefina sua senha no MyFinance",
      html: buildResetPasswordEmail({ name: user.name, link }),
    });

    return res.json({ message: genericMessage });
  } catch (err) {
    return next(err);
  }
};

exports.resendVerification = async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body.email);
    const genericMessage = "Se o email estiver pendente de verificação, um novo link será enviado.";

    const user = await User.findOne({ email });
    if (!user) {
      return res.json({ message: genericMessage });
    }

    if (user.emailVerified) {
      return res.status(400).json({ error: "Email já verificado" });
    }

    const rawToken = crypto.randomBytes(32).toString("hex");
    user.emailVerificationToken = hashToken(rawToken);
    user.emailVerificationExpires = new Date(Date.now() + 1000 * 60 * 60);
    await user.save();

    const link = `${resolveFrontUrl(req)}/verify-email.html?token=${encodeURIComponent(rawToken)}`;

    await sendMailSafe({
      to: user.email,
      subject: "Confirme seu cadastro no MyFinance",
      html: buildVerificationEmail({ name: user.name, link }),
    });

    return res.json({ message: genericMessage });
  } catch (err) {
    return next(err);
  }
};

exports.resetPassword = async (req, res, next) => {
  try {
    const rawToken = String(req.body.token || "").trim();
    const password = String(req.body.password || "");
    const hashed = hashToken(rawToken);

    const user = await User.findOne({
      resetPasswordToken: { $in: [hashed, rawToken] },
      resetPasswordExpires: { $gt: new Date() },
    }).select("+resetPasswordToken +password");

    if (!user) {
      return res.status(400).json({ error: "Este link expirou ou não é mais válido. Peça um novo." });
    }

    user.password = await bcrypt.hash(password, 10);
    user.tokenVersion = Number(user.tokenVersion || 0) + 1;
    user.resetPasswordToken = null;
    user.resetPasswordExpires = null;
    await user.save();

    return res.json({ message: "Senha redefinida com sucesso" });
  } catch (err) {
    return next(err);
  }
};
