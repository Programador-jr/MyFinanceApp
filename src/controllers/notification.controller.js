const Notification = require("../models/Notification");
const notificationService = require("../services/notification.service");
const pushService = require("../services/push.service");

exports.list = async (req, res, next) => {
  try {
    // Fallback do agendador: ao abrir o sino, verifica vencimentos e orçamentos
    // da família (no máximo a cada 15 minutos).
    if (req.familyId) {
      await notificationService.runFamilyChecks(req.familyId, { force: false }).catch(() => {});
    }

    const [items, unreadCount] = await Promise.all([
      Notification.find({ userId: req.userId })
        .sort({ createdAt: -1 })
        .limit(30)
        .lean(),
      Notification.countDocuments({ userId: req.userId, read: false }),
    ]);

    res.json({
      items: items.map((item) => ({
        id: String(item._id),
        type: item.type,
        title: item.title,
        message: item.message,
        read: Boolean(item.read),
        meta: item.meta || null,
        createdAt: item.createdAt,
      })),
      unreadCount,
    });
  } catch (err) {
    next(err);
  }
};

exports.markAsRead = async (req, res, next) => {
  try {
    const updated = await Notification.findOneAndUpdate(
      { _id: req.params.id, userId: req.userId },
      { $set: { read: true } },
      { new: true }
    );

    if (!updated) {
      return res.status(404).json({ error: "Notificação não encontrada" });
    }

    const unreadCount = await Notification.countDocuments({
      userId: req.userId,
      read: false,
    });

    res.json({ ok: true, id: String(updated._id), unreadCount });
  } catch (err) {
    next(err);
  }
};

exports.markAllAsRead = async (req, res, next) => {
  try {
    await Notification.updateMany(
      { userId: req.userId, read: false },
      { $set: { read: true } }
    );
    res.json({ ok: true, unreadCount: 0 });
  } catch (err) {
    next(err);
  }
};

exports.runChecks = async (req, res, next) => {
  try {
    if (!req.familyId) {
      return res.status(400).json({ error: "Usuário sem família" });
    }
    const result = await notificationService.runFamilyChecks(req.familyId, { force: true });
    const unreadCount = await Notification.countDocuments({ userId: req.userId, read: false });
    return res.json({ created: result.created, unreadCount });
  } catch (err) {
    return next(err);
  }
};

/* ===========================
 * Web Push
 * =========================== */
exports.pushPublicKey = async (req, res) => {
  const publicKey = pushService.getPublicKey();
  return res.json({ enabled: Boolean(publicKey), publicKey });
};

exports.pushSubscribe = async (req, res, next) => {
  try {
    if (!pushService.isEnabled()) {
      return res.status(503).json({ error: "Notificações no aparelho não estão disponíveis no servidor" });
    }
    const saved = await pushService.saveSubscription(req.userId, req.body?.subscription || req.body, req.get("user-agent"));
    if (saved.error) return res.status(400).json({ error: saved.error });
    return res.status(201).json({ ok: true });
  } catch (err) {
    return next(err);
  }
};

exports.pushUnsubscribe = async (req, res, next) => {
  try {
    const removed = await pushService.removeSubscription(req.userId, req.body?.endpoint);
    return res.json({ ok: true, removed });
  } catch (err) {
    return next(err);
  }
};

exports.pushTest = async (req, res, next) => {
  try {
    const result = await pushService.sendToUsers([req.userId], {
      title: "Notificações ativadas",
      message: "Você vai receber aqui os avisos de vencimentos e orçamento.",
      link: "dashboard.html",
      type: "system",
      tag: "push-test",
    });
    if (!result.sent) return res.status(404).json({ error: "Nenhum aparelho com notificações ativas" });
    return res.json({ ok: true, sent: result.sent });
  } catch (err) {
    return next(err);
  }
};
