const request = require("supertest");
const { startTestDb, clearTestDb, stopTestDb } = require("./setup");

let app;
let PushSubscription;
let Notification;
let Account;
let pushService;
let notificationService;
let sendSpy;

const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc123-device-token";
const KEYS = {
  p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM",
  auth: "tBHItJI5svbpez7KI4CCXg",
};

beforeAll(async () => {
  await startTestDb();
  delete process.env.VAPID_PUBLIC_KEY;
  delete process.env.VAPID_PRIVATE_KEY;
  app = require("../src/app");
  PushSubscription = require("../src/models/PushSubscription");
  Notification = require("../src/models/Notification");
  Account = require("../src/models/Account");
  pushService = require("../src/services/push.service");
  notificationService = require("../src/services/notification.service");
  await Promise.all([PushSubscription.syncIndexes(), Notification.syncIndexes()]);
});

beforeEach(async () => {
  await clearTestDb();
  notificationService._resetForTests();
  sendSpy = vi.spyOn(pushService._transport, "send").mockResolvedValue({ statusCode: 201 });
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await stopTestDb();
});

async function registerAndLogin(email) {
  const password = "Password1";
  await request(app).post("/api/auth/register").send({ name: "Pessoa", email, password });
  const login = await request(app).post("/api/auth/login").send({ email, password });
  return { token: login.body.token, userId: login.body.user.id || login.body.user._id, familyId: login.body.user.familyId };
}

const waitForPush = () => new Promise((resolve) => setTimeout(resolve, 50));

describe("Web Push", () => {
  it("entrega a chave pública e salva, troca de dono e remove a assinatura", async () => {
    const a = await registerAndLogin("push-a@test.dev");
    const b = await registerAndLogin("push-b@test.dev");

    const key = await request(app).get("/api/notifications/push/public-key").set("Authorization", `Bearer ${a.token}`);
    expect(key.status).toBe(200);
    expect(key.body.enabled).toBe(true);
    expect(key.body.publicKey).toMatch(/^[A-Za-z0-9_-]{80,}$/);

    const sub = await request(app)
      .post("/api/notifications/push/subscribe")
      .set("Authorization", `Bearer ${a.token}`)
      .send({ subscription: { endpoint: ENDPOINT, keys: KEYS } });
    expect(sub.status).toBe(201);

    // Mesmo aparelho, outra conta: a assinatura passa para a conta logada.
    await request(app)
      .post("/api/notifications/push/subscribe")
      .set("Authorization", `Bearer ${b.token}`)
      .send({ subscription: { endpoint: ENDPOINT, keys: KEYS } });
    const docs = await PushSubscription.find({}).lean();
    expect(docs).toHaveLength(1);
    expect(String(docs[0].userId)).toBe(String(b.userId));

    const removed = await request(app)
      .delete("/api/notifications/push/subscribe")
      .set("Authorization", `Bearer ${b.token}`)
      .send({ endpoint: ENDPOINT });
    expect(removed.body.removed).toBe(1);
    expect(await PushSubscription.countDocuments()).toBe(0);
  });

  it("recusa endpoints fora dos serviços de push e chaves inválidas", async () => {
    const { token } = await registerAndLogin("push-bad@test.dev");
    for (const subscription of [
      { endpoint: "http://fcm.googleapis.com/fcm/send/x", keys: KEYS },
      { endpoint: "https://169.254.169.254/latest/meta-data", keys: KEYS },
      { endpoint: "https://evil.example.com/fcm.googleapis.com", keys: KEYS },
      { endpoint: ENDPOINT, keys: { p256dh: "curta", auth: "x" } },
    ]) {
      const res = await request(app)
        .post("/api/notifications/push/subscribe")
        .set("Authorization", `Bearer ${token}`)
        .send({ subscription });
      expect(res.status).toBe(400);
    }
    expect(await PushSubscription.countDocuments()).toBe(0);
  });

  it("envia push só para avisos novos e remove assinaturas expiradas", async () => {
    const { userId, familyId } = await registerAndLogin("push-alert@test.dev");
    await PushSubscription.create({ userId, endpoint: ENDPOINT, keys: KEYS });
    await Account.create({
      familyId,
      userId,
      name: "Internet",
      installmentValue: 100,
      installments: 1,
      firstDueDate: new Date("2026-03-11T12:00:00Z"),
    });
    const now = new Date("2026-03-10T15:00:00.000Z");

    await notificationService.runFamilyChecks(familyId, { only: ["bills"], now });
    await waitForPush();
    expect(sendSpy).toHaveBeenCalledTimes(1);
    const [target, payload] = sendSpy.mock.calls[0];
    expect(target.endpoint).toBe(ENDPOINT);
    expect(JSON.parse(payload)).toMatchObject({ title: "Internet vence amanhã", url: "contas.html" });

    // Mesmo aviso de novo: nada novo, nenhum push.
    await notificationService.runFamilyChecks(familyId, { only: ["bills"], now });
    await waitForPush();
    expect(sendSpy).toHaveBeenCalledTimes(1);

    // O serviço de push diz que a assinatura expirou: ela é apagada.
    sendSpy.mockRejectedValueOnce(Object.assign(new Error("Gone"), { statusCode: 410 }));
    const result = await pushService.sendToUsers([userId], { title: "x", message: "y" });
    expect(result.removed).toBe(1);
    expect(await PushSubscription.countDocuments()).toBe(0);
  });

  it("envia um push de teste para o próprio aparelho", async () => {
    const { token, userId } = await registerAndLogin("push-test@test.dev");
    const none = await request(app).post("/api/notifications/push/test").set("Authorization", `Bearer ${token}`);
    expect(none.status).toBe(404);

    await PushSubscription.create({ userId, endpoint: ENDPOINT, keys: KEYS });
    const ok = await request(app).post("/api/notifications/push/test").set("Authorization", `Bearer ${token}`);
    expect(ok.status).toBe(200);
    expect(ok.body.sent).toBe(1);
  });
});
