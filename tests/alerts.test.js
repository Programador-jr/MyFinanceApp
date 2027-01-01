const request = require("supertest");
const { startTestDb, clearTestDb, stopTestDb } = require("./setup");

let app;
let User;
let Family;
let Category;
let Account;
let Budget;
let Notification;
let CreditCard;
let CardPurchase;
let BankConnection;
let notificationService;
let openFinance;

const WEBHOOK_SECRET = "whsec_alerts_test_secret_123456";

beforeAll(async () => {
  await startTestDb();
  // Pluggy sem credenciais: o webhook só atualiza status, sem sincronizar.
  delete process.env.PLUGGY_CLIENT_ID;
  delete process.env.PLUGGY_CLIENT_SECRET;
  delete process.env.PLUGGY_CONNECT_TOKEN;
  delete process.env.CONNECT_TOKEN;
  process.env.PLUGGY_WEBHOOK_SECRET = WEBHOOK_SECRET;

  app = require("../src/app");
  User = require("../src/models/User");
  Family = require("../src/models/Family");
  Category = require("../src/models/Category");
  Account = require("../src/models/Account");
  Budget = require("../src/models/Budget");
  Notification = require("../src/models/Notification");
  CreditCard = require("../src/models/CreditCard");
  CardPurchase = require("../src/models/CardPurchase");
  BankConnection = require("../src/models/BankConnection");
  notificationService = require("../src/services/notification.service");
  openFinance = require("../src/controllers/openFinance.controller");
  await Notification.syncIndexes();
});

beforeEach(async () => {
  await clearTestDb();
  notificationService._resetForTests();
  openFinance._webhookInternals.reset();
});

afterAll(async () => {
  delete process.env.PLUGGY_WEBHOOK_SECRET;
  await stopTestDb();
});

async function registerAndLogin({ name = "Pessoa", email, password = "Password1", inviteCode }) {
  const reg = await request(app)
    .post("/api/auth/register")
    .send({ name, email, password, ...(inviteCode ? { inviteCode } : {}) });
  expect([200, 201]).toContain(reg.status);
  const login = await request(app).post("/api/auth/login").send({ email, password });
  expect(login.status).toBe(200);
  return { token: login.body.token, userId: login.body.user.id || login.body.user._id, familyId: login.body.user.familyId };
}

async function createFamilyWithMember() {
  const owner = await registerAndLogin({ name: "Dona", email: "owner@alerts.test" });
  const family = await Family.findById(owner.familyId).lean();
  const member = await registerAndLogin({ name: "Membro", email: "member@alerts.test", inviteCode: family.inviteCode });
  expect(String(member.familyId)).toBe(String(owner.familyId));
  return { owner, member, familyId: owner.familyId };
}

// 10/03/2026 12:00 no horário de Brasília.
const NOW = new Date("2026-03-10T15:00:00.000Z");

describe("Categorias: lançamentos reaproveitam a categoria existente", () => {
  it("usa a categoria existente ignorando maiúsculas e acentos, e cria só quando falta", async () => {
    const { token, familyId } = await registerAndLogin({ email: "cat@alerts.test" });
    const auth = { Authorization: `Bearer ${token}` };

    const cat = await request(app).post("/api/categories").set(auth).send({ name: "Alimentação", type: "expense" });
    expect(cat.status).toBe(201);

    const tx = await request(app)
      .post("/api/transactions")
      .set(auth)
      .send({ type: "expense", value: 42, category: "  alimentacao ", date: "2026-03-05" });
    expect(tx.status).toBe(201);
    expect(tx.body.category).toBe("Alimentação");

    const fresh = await request(app)
      .post("/api/transactions")
      .set(auth)
      .send({ type: "expense", value: 10, category: "Pet shop", date: "2026-03-05" });
    expect(fresh.status).toBe(201);
    expect(fresh.body.category).toBe("Pet shop");

    const bulk = await request(app)
      .post("/api/transactions/bulk")
      .set(auth)
      .send({
        transactions: [
          { type: "expense", value: 5, category: "PET SHOP", date: "2026-03-06" },
          { type: "expense", value: 6, category: "ALIMENTAÇÃO", date: "2026-03-06" },
        ],
      });
    expect(bulk.status).toBe(201);
    expect(bulk.body.transactions.map((t) => t.category).sort()).toEqual(["Alimentação", "Pet shop"]);

    const cats = await Category.find({ familyId }).lean();
    expect(cats.filter((c) => /alimenta/i.test(c.name))).toHaveLength(1);
    expect(cats.filter((c) => /pet shop/i.test(c.name))).toHaveLength(1);

    const dup = await request(app).post("/api/categories").set(auth).send({ name: "ALIMENTACAO", type: "expense" });
    expect(dup.status).toBe(400);

    const updated = await request(app)
      .put(`/api/transactions/${fresh.body._id}`)
      .set(auth)
      .send({ category: "alimentação" });
    expect(updated.status).toBe(200);
    expect(updated.body.category).toBe("Alimentação");
  });
});

describe("Notificações de vencimento e orçamento", () => {
  it("avisa contas a vencer, que vencem hoje e vencidas, uma vez por pessoa", async () => {
    const { owner, member, familyId } = await createFamilyWithMember();
    const base = { familyId, userId: owner.userId, accountType: "installment", installmentValue: 100, installments: 3 };

    await Account.create([
      { ...base, name: "Internet", firstDueDate: new Date("2026-03-11T12:00:00Z") },
      { ...base, name: "Aluguel", firstDueDate: new Date("2026-03-10T12:00:00Z") },
      { ...base, name: "Celular", firstDueDate: new Date("2026-03-01T12:00:00Z") },
      { ...base, name: "Antiga", firstDueDate: new Date("2025-12-01T12:00:00Z") },
      { ...base, name: "Longe", firstDueDate: new Date("2026-04-20T12:00:00Z") },
    ]);

    const first = await notificationService.runFamilyChecks(familyId, { only: ["bills"], now: NOW });
    expect(first.created).toBe(6); // 3 avisos x 2 pessoas

    const ownerNotifs = await Notification.find({ userId: owner.userId }).lean();
    const byType = Object.fromEntries(ownerNotifs.map((n) => [n.type, n]));
    expect(byType.bill_due_soon.title).toBe("Internet vence amanhã");
    expect(byType.bill_due_today.title).toBe("Aluguel vence hoje");
    expect(byType.bill_overdue.title).toBe("Celular está vencida");
    expect(byType.bill_overdue.meta.link).toBe("contas.html");
    expect(await Notification.countDocuments({ userId: member.userId })).toBe(3);

    const second = await notificationService.runFamilyChecks(familyId, { only: ["bills"], now: NOW });
    expect(second.created).toBe(0);
  });

  it("avisa fatura de cartão perto do vencimento e limite quase no fim", async () => {
    const { owner, familyId } = await registerAndLogin({ email: "card@alerts.test" }).then((o) => ({
      owner: o,
      familyId: o.familyId,
    }));
    const card = await CreditCard.create({
      familyId,
      userId: owner.userId,
      name: "Roxinho",
      limit: 1000,
      closingDay: 5,
      dueDay: 12,
    });
    await CardPurchase.create({
      familyId,
      userId: owner.userId,
      cardId: card._id,
      description: "Notebook",
      totalAmount: 950,
      installments: 1,
      installmentAmount: 950,
      purchaseDate: new Date("2026-02-20T12:00:00Z"),
      firstBillingYear: 2026,
      firstBillingMonth: 3,
    });

    const res = await notificationService.runFamilyChecks(familyId, { only: ["invoices", "cardLimits"], now: NOW });
    expect(res.created).toBe(2);
    const types = (await Notification.find({ familyId }).lean()).map((n) => n.type).sort();
    expect(types).toEqual(["card_limit_high", "invoice_due_soon"]);
  });

  it("avisa orçamento perto do limite, estourado e limite mensal da família", async () => {
    const { token, familyId } = await registerAndLogin({ email: "budget@alerts.test" });
    const auth = { Authorization: `Bearer ${token}` };

    // Orçamentos são criados a partir de categorias existentes.
    await Category.create({ familyId, name: "Alimentação", type: "expense" });
    await Budget.create([
      { familyId, category: "Alimentação", monthlyLimit: 100, alertThreshold: 80 },
      { familyId, category: "Lazer", monthlyLimit: 100, alertThreshold: 80 },
      { familyId, category: "Saúde", monthlyLimit: 500 },
    ]);
    await Family.updateOne({ _id: familyId }, { $set: { "financialSettings.monthlySpendingLimit": 150 } });

    for (const body of [
      { type: "expense", value: 120, category: "alimentacao", date: "2026-03-05" },
      { type: "expense", value: 85, category: "Lazer", date: "2026-03-06" },
      { type: "expense", value: 10, category: "Saúde", date: "2026-03-06" },
      { type: "expense", value: 999, category: "Lazer", date: "2026-02-10" },
    ]) {
      const tx = await request(app).post("/api/transactions").set(auth).send(body);
      expect(tx.status).toBe(201);
    }

    const res = await notificationService.runFamilyChecks(familyId, { only: ["budgets"], now: NOW });
    expect(res.created).toBe(3);
    const notifs = await Notification.find({ familyId }).lean();
    const byType = Object.fromEntries(notifs.map((n) => [n.type, n]));
    expect(byType.budget_exceeded.title).toBe("Orçamento de Alimentação estourado");
    expect(byType.budget_warning.title).toBe("Lazer: 85% do orçamento");
    expect(byType.monthly_limit_exceeded).toBeTruthy();
  });

  it("verifica sob demanda pela API sem duplicar avisos", async () => {
    const { token, familyId, userId } = await registerAndLogin({ email: "api@alerts.test" });
    const auth = { Authorization: `Bearer ${token}` };
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await Account.create({
      familyId,
      userId,
      name: "Conta de luz",
      installmentValue: 80,
      installments: 1,
      firstDueDate: yesterday,
    });

    const check = await request(app).post("/api/notifications/check").set(auth);
    expect(check.status).toBe(200);
    expect(check.body.created).toBe(1);

    const again = await request(app).post("/api/notifications/check").set(auth);
    expect(again.body.created).toBe(0);

    const list = await request(app).get("/api/notifications").set(auth);
    expect(list.status).toBe(200);
    expect(list.body.items.filter((n) => n.type === "bill_overdue")).toHaveLength(1);
  });
});

describe("Webhook Pluggy", () => {
  async function createConnection(familyId, userId) {
    return BankConnection.create({
      familyId,
      userId,
      pluggyItemId: "item-alerts-01",
      connectorName: "Banco Teste",
      status: "UPDATED",
    });
  }

  it("exige o segredo no cabeçalho, ignora outro clientId e eventos repetidos", async () => {
    const { familyId, userId } = await registerAndLogin({ email: "hook@alerts.test" });
    const connection = await createConnection(familyId, userId);
    const payload = { event: "item/error", eventId: "evt-1", itemId: "item-alerts-01", error: { code: "INVALID_CREDENTIALS", message: "Senha inválida" } };

    const noSecret = await request(app).post("/api/open-finance/webhook").send(payload);
    expect(noSecret.status).toBe(401);

    const wrong = await request(app).post("/api/open-finance/webhook").set("X-Webhook-Secret", "errado").send(payload);
    expect(wrong.status).toBe(401);

    const ok = await request(app).post("/api/open-finance/webhook").set("X-Webhook-Secret", WEBHOOK_SECRET).send(payload);
    expect(ok.status).toBe(200);
    expect(ok.body.received).toBe(true);
    await openFinance._webhookInternals.waitForIdle();

    const updated = await BankConnection.findById(connection._id).lean();
    expect(updated.status).toBe("LOGIN_ERROR");
    expect(updated.lastError).toBe("Senha inválida");
    expect(updated.lastWebhookEvent).toBe("item/error");
    const alert = await Notification.findOne({ familyId, type: "bank_connection_error" }).lean();
    expect(alert.title).toBe("Conexão com Banco Teste precisa de atenção");

    const repeated = await request(app).post("/api/open-finance/webhook").set("X-Webhook-Secret", WEBHOOK_SECRET).send(payload);
    expect(repeated.body.ignored).toBe("duplicate_event");

    const otherClient = await request(app)
      .post("/api/open-finance/webhook")
      .set("X-Webhook-Secret", WEBHOOK_SECRET)
      .send({ ...payload, eventId: "evt-2", clientId: "outro-app" });
    expect(otherClient.status).toBe(200);
  });

  it("não sincroniza sem credenciais da Pluggy (reserva desligada)", async () => {
    const result = await openFinance.syncStaleConnections({ maxAgeHours: 1 });
    expect(result.skipped).toBe("pluggy_not_configured");
  });
});
