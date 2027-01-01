const http = require("http");
const crypto = require("crypto");
const request = require("supertest");
const { startTestDb, clearTestDb, stopTestDb } = require("./setup");

let app;
let Transaction;
let CreditCard;
let CardPurchase;
let CardInvoicePayment;
let BankConnection;
let pluggyService;
let mockServer;
let mockPluggyState;

function signPluggyWebhook(rawBody, secret, timestamp = Math.floor(Date.now() / 1000)) {
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`, "utf8")
    .digest("hex");
  return `t=${timestamp},v1=${sig}`;
}

function startMockPluggyServer() {
  return new Promise((resolve) => {
    mockPluggyState = {
      authCalls: 0,
      deletedItems: [],
      extraBankTx: null,
      // Bank data that only shows up once an item refresh (PATCH) has finished at Pluggy
      txAfterRefresh: null,
      refreshPolls: 0,
      patchCalls: 0,
      itemUpdatedAt: "2026-12-14T15:00:00.000Z",
    };

    const server = http.createServer((req, res) => {
      const url = new URL(req.url, "http://127.0.0.1");
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        const raw = Buffer.concat(chunks).toString("utf8");
        const body = raw ? JSON.parse(raw) : {};

        res.setHeader("Content-Type", "application/json");

        if (req.method === "POST" && url.pathname === "/auth") {
          mockPluggyState.authCalls += 1;
          if (body.clientId !== "00000000-0000-4000-8000-000000000001" || body.clientSecret !== "test-client-secret") {
            res.statusCode = 401;
            return res.end(JSON.stringify({ message: "Invalid credentials" }));
          }
          return res.end(JSON.stringify({ apiKey: "mock-pluggy-api-key" }));
        }

        if (req.headers["x-api-key"] !== "mock-pluggy-api-key") {
          res.statusCode = 401;
          return res.end(JSON.stringify({ message: "Unauthorized" }));
        }

        if (req.method === "POST" && url.pathname === "/connect_token") {
          return res.end(
            JSON.stringify({
              accessToken: body.itemId ? `reconnect-token-${body.itemId}` : "fresh-connect-token-123",
            })
          );
        }

        if (req.method === "GET" && url.pathname === "/items/item-nubank-01") {
          return res.end(
            JSON.stringify({
              id: "item-nubank-01",
              ...(() => {
                // Still collecting for one poll after a PATCH, then done with fresh data
                if (mockPluggyState.refreshPolls > 0) {
                  mockPluggyState.refreshPolls -= 1;
                  return { status: "UPDATING", executionStatus: "TRANSACTIONS_IN_PROGRESS" };
                }
                return { status: "UPDATED", executionStatus: "SUCCESS" };
              })(),
              lastUpdatedAt: mockPluggyState.itemUpdatedAt,
              connector: {
                id: 212,
                name: "Nubank",
                imageUrl: "https://cdn.pluggy.ai/assets/connector-icons/212.svg",
                primaryColor: "820AD1",
              },
            })
          );
        }

        if (req.method === "PATCH" && url.pathname === "/items/item-nubank-01") {
          mockPluggyState.patchCalls += 1;
          mockPluggyState.refreshPolls = 1;
          setTimeout(() => {
            mockPluggyState.itemUpdatedAt = new Date().toISOString();
            if (mockPluggyState.txAfterRefresh) {
              mockPluggyState.extraBankTx = mockPluggyState.txAfterRefresh;
              mockPluggyState.txAfterRefresh = null;
            }
          }, 50);
          return res.end(JSON.stringify({ id: "item-nubank-01", status: "UPDATING" }));
        }

        if (req.method === "DELETE" && url.pathname === "/items/item-nubank-01") {
          mockPluggyState.deletedItems.push("item-nubank-01");
          return res.end(JSON.stringify({ ok: true }));
        }

        if (req.method === "GET" && url.pathname === "/accounts") {
          return res.end(
            JSON.stringify({
              results: [
                {
                  id: "acc-bank-01",
                  itemId: "item-nubank-01",
                  type: "BANK",
                  subtype: "CHECKING_ACCOUNT",
                  name: "Conta Nu",
                  number: "0001-987654",
                  currencyCode: "BRL",
                  balance: 4820.5,
                },
                {
                  id: "acc-credit-01",
                  itemId: "item-nubank-01",
                  type: "CREDIT",
                  subtype: "CREDIT_CARD",
                  name: "Cartão Ultravioleta",
                  number: "5482 **** **** 4821",
                  currencyCode: "BRL",
                  balance: 890.0,
                  creditData: {
                    brand: "MASTERCARD",
                    level: "BLACK",
                    creditLimit: 9000,
                    availableCreditLimit: 8110,
                    balanceCloseDate: "2026-12-25T00:00:00.000Z",
                    balanceDueDate: "2027-01-05T00:00:00.000Z",
                  },
                },
              ],
            })
          );
        }

        if (req.method === "GET" && url.pathname === "/investments") {
          return res.end(
            JSON.stringify({
              results: [
                {
                  id: "inv-cdb-01",
                  itemId: "item-nubank-01",
                  type: "FIXED_INCOME",
                  subtype: "CDB",
                  name: "CDB LIQUIDEZ DIÁRIA — NU FINANCEIRA",
                  institution: { name: "Nubank" },
                  balance: 1500,
                  amount: 1400,
                  amountProfit: 100,
                  rate: 100,
                  rateType: "CDI",
                  annualRate: 13.15,
                  status: "ACTIVE",
                },
              ],
              totalPages: 1,
            })
          );
        }

        if (req.method === "GET" && url.pathname === "/transactions") {
          res.statusCode = 410;
          return res.end(
            JSON.stringify({
              message: "This endpoint is deprecated. Use GET /v2/transactions with cursor pagination instead.",
            })
          );
        }

        if (req.method === "GET" && url.pathname === "/v2/transactions") {
          const accountId = url.searchParams.get("accountId");
          const after = url.searchParams.get("after");
          const dateFrom = url.searchParams.get("dateFrom");

          if (accountId === "acc-bank-01") {
            if (!after) {
              // Page 1 of cursor pagination
              return res.end(
                JSON.stringify({
                  results: [
                    {
                      id: "tx-bank-1",
                      accountId: "acc-bank-01",
                      date: "2026-12-05T12:00:00.000Z",
                      description: "Salário Empresa LTDA",
                      amount: 6500,
                      type: "CREDIT",
                      category: "Salary",
                    },
                  ],
                  next: `?accountId=acc-bank-01${dateFrom ? `&dateFrom=${encodeURIComponent(dateFrom)}` : ""}&after=cursor_page_2`,
                })
              );
            }

            if (after === "cursor_page_2") {
              const results = [
                {
                  id: "tx-bank-2",
                  accountId: "acc-bank-01",
                  date: "2026-12-08T12:00:00.000Z",
                  description: "Supermercado Carrefour",
                  amount: -320.4,
                  type: "DEBIT",
                  category: "Groceries",
                },
              ];
              if (mockPluggyState.extraBankTx) {
                results.push(mockPluggyState.extraBankTx);
              }
              return res.end(JSON.stringify({ results, next: null }));
            }
          }

          if (accountId === "acc-credit-01") {
            return res.end(
              JSON.stringify({
                results: [
                  {
                    id: "tx-card-1",
                    accountId: "acc-credit-01",
                    date: "2026-12-10T12:00:00.000Z",
                    description: "Uber Viagem",
                    amount: 42.9,
                    type: "DEBIT",
                    category: "Transportation",
                  },
                  {
                    id: "tx-card-bill-payment",
                    accountId: "acc-credit-01",
                    date: "2026-12-05T12:00:00.000Z",
                    description: "Pagamento recebido",
                    amount: -1200,
                    type: "CREDIT",
                    category: "Credit card payment",
                  },
                ],
                next: null,
              })
            );
          }

          return res.end(JSON.stringify({ results: [], next: null }));
        }

        res.statusCode = 404;
        return res.end(JSON.stringify({ message: "Not found" }));
      });
    });

    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function createAuthSession(email = "openfin@example.com") {
  await request(app).post("/api/auth/register").send({
    name: "Open Finance User",
    email,
    password: "Password1",
  });
  const login = await request(app).post("/api/auth/login").send({
    email,
    password: "Password1",
  });
  return { token: login.body.token, user: login.body.user };
}

beforeAll(async () => {
  await startTestDb();
  const started = await startMockPluggyServer();
  mockServer = started.server;

  process.env.PLUGGY_API_URL = started.url;
  process.env.PLUGGY_CLIENT_ID = "00000000-0000-4000-8000-000000000001";
  process.env.PLUGGY_CLIENT_SECRET = "test-client-secret";
  process.env.PLUGGY_WEBHOOK_SECRET = "whsec_test_secret_1234567890abcdef";
  process.env.PLUGGY_INCLUDE_SANDBOX = "true";
  process.env.PLUGGY_WEBHOOK_DEBOUNCE_MS = "0";
  process.env.PLUGGY_REFRESH_POLL_MS = "200";

  app = require("../src/app");
  Transaction = require("../src/models/Transaction");
  CreditCard = require("../src/models/CreditCard");
  CardPurchase = require("../src/models/CardPurchase");
  CardInvoicePayment = require("../src/models/CardInvoicePayment");
  BankConnection = require("../src/models/BankConnection");
  pluggyService = require("../src/services/pluggy.service");
});

beforeEach(async () => {
  await clearTestDb();
  pluggyService.resetAuthCache();
  mockPluggyState.authCalls = 0;
  mockPluggyState.deletedItems = [];
  mockPluggyState.extraBankTx = null;
  mockPluggyState.txAfterRefresh = null;
  mockPluggyState.refreshPolls = 0;
  mockPluggyState.patchCalls = 0;
  require("../src/controllers/openFinance.controller")._webhookInternals.resetRefreshState();
});

afterAll(async () => {
  if (mockServer) {
    await new Promise((resolve) => mockServer.close(resolve));
  }
  await stopTestDb();
});

describe("Open Finance (Pluggy) Integration", () => {
  it("creates connect tokens, syncs BANK transactions + CREDIT cards without duplicates, and verifies HMAC webhooks", async () => {
    const { token } = await createAuthSession("pluggy@example.com");

    // 1. Config check
    const cfg = await request(app)
      .get("/api/open-finance/config")
      .set("Authorization", `Bearer ${token}`);
    expect(cfg.status).toBe(200);
    expect(cfg.body.configured).toBe(true);
    expect(cfg.body.webhookConfigured).toBe(true);

    // 2. Connect Token generation (caches API key)
    const tok1 = await request(app)
      .post("/api/open-finance/connect-token")
      .set("Authorization", `Bearer ${token}`)
      .send({});
    expect(tok1.status).toBe(200);
    expect(tok1.body.accessToken).toBe("fresh-connect-token-123");
    expect(mockPluggyState.authCalls).toBe(1);

    // 3. Register connection => imports 2 BANK transactions + creates 1 CreditCard + imports 1 CardPurchase (skips bill payment CREDIT)
    const reg = await request(app)
      .post("/api/open-finance/connections")
      .set("Authorization", `Bearer ${token}`)
      .send({ itemId: "item-nubank-01", syncDays: 90, syncCreditCards: true });

    expect(reg.status).toBe(201);
    expect(reg.body.connection.connectorName).toBe("Nubank");
    expect(reg.body.connection.accounts.length).toBe(2);
    expect(reg.body.syncSummary.importedTransactions).toBe(2);
    expect(reg.body.syncSummary.importedCardPurchases).toBe(1);
    // Reused cached Pluggy API key
    expect(mockPluggyState.authCalls).toBe(1);

    const txs = await Transaction.find({}).lean();
    expect(txs.length).toBe(2);
    // Only checking/debit (BANK) account movements become lançamentos; card purchases and
    // card bill payments stay on the card side (CardPurchase / CardInvoicePayment)
    expect(txs.every((t) => t.pluggyAccountId === "acc-bank-01")).toBe(true);
    expect(txs.some((t) => /uber|fatura/i.test(t.description || ""))).toBe(false);
    const salary = txs.find((t) => t.type === "income");
    const grocery = txs.find((t) => t.type === "expense");
    expect(salary.value).toBe(6500);
    expect(salary.category).toBe("Salário");
    expect(grocery.value).toBe(320.4);
    expect(grocery.category).toBe("Alimentação");

    const cards = await CreditCard.find({}).lean();
    expect(cards.length).toBe(1);
    expect(cards[0].limit).toBe(9000);
    expect(cards[0].last4).toBe("4821");
    expect(cards[0].brand).toBe("mastercard");
    expect(cards[0].name).not.toMatch(/institui[çc][ãa]o financeira/i);
    expect(cards[0].institutionName).toBe("Nubank");
    expect(cards[0].syncedAvailableLimit).toBe(8110);

    // Automatic invoice payment computed from Pluggy CREDIT "Pagamento de fatura" (Dec 2026)
    expect(reg.body.syncSummary.autoPaidInvoices).toBe(1);
    const autoPayments = await CardInvoicePayment.find({ cardId: cards[0]._id }).lean();
    expect(autoPayments.length).toBe(1);
    expect(autoPayments[0].year).toBe(2026);
    expect(autoPayments[0].month).toBe(12);
    expect(autoPayments[0].amount).toBe(1200);
    expect(autoPayments[0].source).toBe("open_finance");

    // Dedicated card invoice endpoint reflects auto-paid status + categoryBreakdown + recentMonths
    const paidInvRes = await request(app)
      .get(`/api/cards/${cards[0]._id}/invoice?year=2026&month=12`)
      .set("Authorization", `Bearer ${token}`);
    expect(paidInvRes.status).toBe(200);
    expect(paidInvRes.body.invoice.status).toBe("paid");
    expect(paidInvRes.body.invoice.payment.source).toBe("open_finance");
    expect(Array.isArray(paidInvRes.body.categoryBreakdown)).toBe(true);
    expect(paidInvRes.body.recentMonths.length).toBe(6);

    const purchases = await CardPurchase.find({}).lean();
    expect(purchases.length).toBe(1);
    expect(purchases[0].description).toBe("Uber Viagem");
    expect(purchases[0].category).toBe("Transporte");
    expect(purchases[0].totalAmount).toBe(42.9);

    // 4. Re-sync is 100% idempotent (0 duplicates created)
    const connId = reg.body.connection._id;
    const resync = await request(app)
      .post(`/api/open-finance/connections/${connId}/sync`)
      .set("Authorization", `Bearer ${token}`)
      .send({ days: 90, triggerRefresh: true });
    expect(resync.status).toBe(200);
    expect(resync.body.syncSummary.importedTransactions).toBe(0);
    expect(resync.body.syncSummary.skippedTransactions).toBe(2);
    expect(resync.body.syncSummary.importedCardPurchases).toBe(0);
    expect(resync.body.syncSummary.skippedCardPurchases).toBe(1);

    // 5. Webhook rejects invalid or expired HMAC signature with 401
    const webhookPayload = JSON.stringify({
      event: "transactions/created",
      clientId: "00000000-0000-4000-8000-000000000001",
      itemId: "item-nubank-01",
    });

    const badWebhook = await request(app)
      .post("/api/open-finance/webhook")
      .set("Content-Type", "application/json")
      .set("X-Pluggy-Signature", "t=9999999999,v1=invalidhash")
      .send(webhookPayload);
    expect(badWebhook.status).toBe(401);

    const expiredSig = signPluggyWebhook(
      webhookPayload,
      process.env.PLUGGY_WEBHOOK_SECRET,
      Math.floor(Date.now() / 1000) - 600
    );
    const expiredWebhook = await request(app)
      .post("/api/open-finance/webhook")
      .set("Content-Type", "application/json")
      .set("X-Pluggy-Signature", expiredSig)
      .send(webhookPayload);
    expect(expiredWebhook.status).toBe(401);

    // 6. Valid signed webhook syncs newly arrived bank transaction automatically
    mockPluggyState.extraBankTx = {
      id: "tx-bank-3",
      accountId: "acc-bank-01",
      date: "2026-12-12T12:00:00.000Z",
      description: "Farmácia Drogasil",
      amount: -89.9,
      type: "DEBIT",
      category: "Health",
    };

    const validSig = signPluggyWebhook(webhookPayload, process.env.PLUGGY_WEBHOOK_SECRET);
    const okWebhook = await request(app)
      .post("/api/open-finance/webhook")
      .set("Content-Type", "application/json")
      .set("X-Pluggy-Signature", validSig)
      .send(webhookPayload);
    expect(okWebhook.status).toBe(200);
    expect(okWebhook.body.received).toBe(true);
    // O webhook responde antes e sincroniza em seguida.
    await require("../src/controllers/openFinance.controller")._webhookInternals.waitForIdle();

    const txsAfterWebhook = await Transaction.find({}).lean();
    expect(txsAfterWebhook.length).toBe(3);

    // 6b. Overview analytics endpoint separates bank accounts from credit cards and aggregates investments/evolution
    const ovRes = await request(app)
      .get("/api/open-finance/overview?month=12&year=2026")
      .set("Authorization", `Bearer ${token}`);
    expect(ovRes.status).toBe(200);
    expect(ovRes.body.bankAccounts.totalBalance).toBe(4820.5);
    expect(ovRes.body.bankAccounts.institutions.length).toBe(1);
    expect(ovRes.body.bankAccounts.institutions[0].accounts.every((a) => a.type === "BANK")).toBe(true);
    expect(ovRes.body.creditCards.count).toBe(1);
    expect(ovRes.body.creditCards.totalInvoice).toBe(890);
    expect(ovRes.body.creditCards.totalLimit).toBe(9000);
    expect(ovRes.body.balanceEvolution.points.length).toBe(12);
    expect(ovRes.body.investments.totalBalance).toBe(1500);
    expect(ovRes.body.investments.groups[0].type).toBe("FIXED_INCOME");
    expect(ovRes.body.topCategories.length).toBeGreaterThan(0);
    expect(ovRes.body.topExpenses.length).toBeGreaterThan(0);
    expect(ovRes.body.transactions.items.length).toBeGreaterThanOrEqual(4);

    // 6c. Uncategorized bank transaction enters pending approval + notifies user, excluded from Dashboard until approved
    mockPluggyState.extraBankTx = {
      id: "tx-bank-uncat-4",
      accountId: "acc-bank-01",
      date: "2026-12-14T12:00:00.000Z",
      description: "TED ENVIADA CARLOS SILVA",
      amount: -250.0,
      type: "DEBIT",
      category: "",
    };

    const syncUncat = await request(app)
      .post(`/api/open-finance/connections/${connId}/sync`)
      .set("Authorization", `Bearer ${token}`)
      .send({ days: 90, triggerRefresh: false });
    expect(syncUncat.status).toBe(200);
    expect(syncUncat.body.syncSummary.pendingApprovalTransactions).toBe(1);

    const pendingRes = await request(app)
      .get("/api/transactions/pending")
      .set("Authorization", `Bearer ${token}`);
    expect(pendingRes.status).toBe(200);
    expect(pendingRes.body.count).toBe(1);
    const pendingTx = pendingRes.body.transactions[0];
    expect(pendingTx.approvalStatus).toBe("pending");
    expect(pendingTx.category).toBe("Sem categoria");
    expect(pendingTx.institutionName).toBe("Nubank");

    // Notification created for pending approval
    const notifRes = await request(app)
      .get("/api/notifications")
      .set("Authorization", `Bearer ${token}`);
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.unreadCount).toBeGreaterThanOrEqual(1);
    expect(
      notifRes.body.items.some((n) => n.type === "pending_transactions_approval")
    ).toBe(true);

    // Dashboard excludes pending tx from expense, exposes bankAccounts, and supports per-bank exclusion
    const prefEnableOf = await request(app)
      .patch("/api/dashboard/preferences")
      .set("Authorization", `Bearer ${token}`)
      .send({ balanceConfig: { includeOpenFinance: true, excludedOpenFinanceAccountIds: [] } });
    expect(prefEnableOf.status).toBe(200);

    const dashBeforeApprove = await request(app)
      .get("/api/dashboard/summary?month=12&year=2026")
      .set("Authorization", `Bearer ${token}`);
    expect(dashBeforeApprove.status).toBe(200);
    expect(dashBeforeApprove.body.pendingApprovalCount).toBe(1);
    expect(dashBeforeApprove.body.bankAccounts.length).toBe(1);
    expect(dashBeforeApprove.body.bankAccounts[0].pluggyAccountId).toBe("acc-bank-01");
    // Expense = 320.40 + 89.90 = 410.30 (250.00 pending NOT included yet)
    expect(dashBeforeApprove.body.expense).toBe(410.3);
    expect(dashBeforeApprove.body.income).toBe(6500);
    expect(dashBeforeApprove.body.balanceBreakdown.openFinanceTotal).toBe(4820.5);

    // Approve pending tx with category -> now counted in Dashboard expense
    const approveRes = await request(app)
      .patch(`/api/transactions/${pendingTx._id}/approve`)
      .set("Authorization", `Bearer ${token}`)
      .send({ category: "Pessoal" });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.approvalStatus).toBe("approved");
    expect(approveRes.body.category).toBe("Pessoal");

    const dashAfterApprove = await request(app)
      .get("/api/dashboard/summary?month=12&year=2026")
      .set("Authorization", `Bearer ${token}`);
    expect(dashAfterApprove.status).toBe(200);
    expect(dashAfterApprove.body.pendingApprovalCount).toBe(0);
    expect(dashAfterApprove.body.expense).toBe(660.3);

    // Exclude acc-bank-01 from Dashboard summary -> bank balance AND bank income/expense drop to 0
    const prefExcludeBank = await request(app)
      .patch("/api/dashboard/preferences")
      .set("Authorization", `Bearer ${token}`)
      .send({
        balanceConfig: {
          includeOpenFinance: true,
          excludedOpenFinanceAccountIds: ["acc-bank-01"],
        },
      });
    expect(prefExcludeBank.status).toBe(200);

    const dashExcluded = await request(app)
      .get("/api/dashboard/summary?month=12&year=2026")
      .set("Authorization", `Bearer ${token}`);
    expect(dashExcluded.status).toBe(200);
    expect(dashExcluded.body.balanceBreakdown.openFinanceTotal).toBe(0);
    expect(dashExcluded.body.income).toBe(0);
    expect(dashExcluded.body.expense).toBe(0);
    expect(dashExcluded.body.bankAccounts[0].includedInSummary).toBe(false);

    // 7. Account sync toggle + disconnect deletes remote item on Pluggy
    const toggle = await request(app)
      .patch(`/api/open-finance/connections/${connId}/accounts/acc-credit-01`)
      .set("Authorization", `Bearer ${token}`)
      .send({ syncEnabled: false });
    expect(toggle.status).toBe(200);
    const toggledAcc = toggle.body.connection.accounts.find((a) => a.pluggyAccountId === "acc-credit-01");
    expect(toggledAcc.syncEnabled).toBe(false);

    const disconnect = await request(app)
      .delete(`/api/open-finance/connections/${connId}`)
      .set("Authorization", `Bearer ${token}`);
    expect(disconnect.status).toBe(200);
    expect(mockPluggyState.deletedItems).toContain("item-nubank-01");
    expect(await BankConnection.countDocuments({})).toBe(0);
  });
  it("lets every family member link Meu Pluggy on the free plan and limits management to the linker or the owner", async () => {
    await clearTestDb();
    const register = async (name, email, inviteCode) => {
      await request(app)
        .post("/api/auth/register")
        .send({ name, email, password: "Password1", ...(inviteCode ? { inviteCode } : {}) });
      const login = await request(app).post("/api/auth/login").send({ email, password: "Password1" });
      return login.body.token;
    };

    const ownerToken = await register("Dona Casa", "fam-owner@example.com");
    const invite = await request(app)
      .get("/api/family/invite-code")
      .set("Authorization", `Bearer ${ownerToken}`);
    const memberToken = await register("Filho Um", "fam-member@example.com", invite.body.inviteCode);
    const otherToken = await register("Filha Dois", "fam-other@example.com", invite.body.inviteCode);

    // Free plan (default) with family linking on: a member may open the widget and register an item
    const cfg = await request(app)
      .get("/api/open-finance/config")
      .set("Authorization", `Bearer ${memberToken}`);
    expect(cfg.body.personalPlan).toBe(true);
    expect(cfg.body.familyLinking).toBe(true);
    expect(cfg.body.canLinkBanks).toBe(true);

    const tok = await request(app)
      .post("/api/open-finance/connect-token")
      .set("Authorization", `Bearer ${memberToken}`)
      .send({});
    expect(tok.status).toBe(200);

    const reg = await request(app)
      .post("/api/open-finance/connections")
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ itemId: "item-nubank-01", syncDays: 90, syncCreditCards: true });
    expect(reg.status).toBe(201);
    const connId = reg.body.connection._id;

    // Everyone in the family sees who linked it
    const ownerList = await request(app)
      .get("/api/open-finance/connections")
      .set("Authorization", `Bearer ${ownerToken}`);
    expect(ownerList.body.connections[0].connectedBy.name).toBe("Filho Um");
    expect(ownerList.body.connections[0].connectedBy.isMe).toBe(false);
    expect(ownerList.body.connections[0].canManage).toBe(true);

    const otherList = await request(app)
      .get("/api/open-finance/connections")
      .set("Authorization", `Bearer ${otherToken}`);
    expect(otherList.body.connections[0].canManage).toBe(false);

    // Another member cannot pause accounts or remove it
    const accId = reg.body.connection.accounts[0].pluggyAccountId;
    const otherToggle = await request(app)
      .patch(`/api/open-finance/connections/${connId}/accounts/${accId}`)
      .set("Authorization", `Bearer ${otherToken}`)
      .send({ syncEnabled: false });
    expect(otherToggle.status).toBe(403);
    const otherDelete = await request(app)
      .delete(`/api/open-finance/connections/${connId}`)
      .set("Authorization", `Bearer ${otherToken}`);
    expect(otherDelete.status).toBe(403);

    // The member who linked it can remove it
    const memberDelete = await request(app)
      .delete(`/api/open-finance/connections/${connId}`)
      .set("Authorization", `Bearer ${memberToken}`);
    expect(memberDelete.status).toBe(200);

    // With PLUGGY_FAMILY_LINKING=false only the owner may link
    process.env.PLUGGY_FAMILY_LINKING = "false";
    try {
      const blocked = await request(app)
        .post("/api/open-finance/connect-token")
        .set("Authorization", `Bearer ${memberToken}`)
        .send({});
      expect(blocked.status).toBe(403);
      const ownerTok = await request(app)
        .post("/api/open-finance/connect-token")
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({});
      expect(ownerTok.status).toBe(200);
    } finally {
      delete process.env.PLUGGY_FAMILY_LINKING;
    }
  });
  it("never answers 401 for Pluggy problems (which would log the person out) and explains bad config", async () => {
    await clearTestDb();
    const { token } = await createAuthSession("pluggy-badcfg@example.com");
    const saved = {
      id: process.env.PLUGGY_CLIENT_ID,
      ct: process.env.CONNECT_TOKEN,
    };
    // Expired static token (exp in 2001) + invalid Client ID (not a UUID)
    const expiredJwt = `x.${Buffer.from(JSON.stringify({ exp: 1000000000 })).toString("base64url")}.y`;
    process.env.PLUGGY_CLIENT_ID = "minha-aplicacao";
    process.env.CONNECT_TOKEN = expiredJwt;
    try {
      const cfg = await request(app)
        .get("/api/open-finance/config")
        .set("Authorization", `Bearer ${token}`);
      expect(cfg.body.configured).toBe(false);

      const tok = await request(app)
        .post("/api/open-finance/connect-token")
        .set("Authorization", `Bearer ${token}`)
        .send({});
      expect(tok.status).not.toBe(401);
      expect(tok.status).toBe(503);
      expect(tok.body.error).toMatch(/expirou/);

      // Without any token, the 503 message reaches the person instead of "Erro interno do servidor"
      delete process.env.CONNECT_TOKEN;
      const none = await request(app)
        .post("/api/open-finance/connect-token")
        .set("Authorization", `Bearer ${token}`)
        .send({});
      expect(none.status).toBe(503);
      expect(none.body.error).not.toMatch(/interno/i);
    } finally {
      process.env.PLUGGY_CLIENT_ID = saved.id;
      if (saved.ct === undefined) delete process.env.CONNECT_TOKEN;
      else process.env.CONNECT_TOKEN = saved.ct;
    }
  });
  it("does not count a card bill payment twice when it is paid in the app and also imported from the bank", async () => {
    const createManualCardWithPurchase = async (token, totalAmount, purchaseDate) => {
      const cardRes = await request(app)
        .post("/api/cards")
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Itaú Click", brand: "visa", color: "orange", limit: 5000, closingDay: 25, dueDay: 5 });
      expect(cardRes.status).toBe(201);
      const purchase = await request(app)
        .post(`/api/cards/${cardRes.body._id}/purchases`)
        .set("Authorization", `Bearer ${token}`)
        .send({ description: "Mercado", category: "Alimentação", totalAmount, installments: 1, purchaseDate });
      expect(purchase.status).toBe(201);
      return { cardId: cardRes.body._id, billing: purchase.body };
    };

    // A) Paid in the app first, then the bank debit arrives through Open Finance
    await clearTestDb();
    const a = await createAuthSession("bill-a@example.com");
    const cardA = await createManualCardWithPurchase(a.token, 500, "2026-10-10");
    const payA = await request(app)
      .post(`/api/cards/${cardA.cardId}/invoice/pay`)
      .set("Authorization", `Bearer ${a.token}`)
      .send({ year: cardA.billing.firstBillingYear, month: cardA.billing.firstBillingMonth, paidAt: "2026-11-04", syncWallet: true });
    expect(payA.status).toBe(200);
    expect(payA.body.linkedExistingTransaction).toBe(false);

    mockPluggyState.extraBankTx = {
      id: "tx-bill-a",
      accountId: "acc-bank-01",
      date: "2026-11-05T12:00:00.000Z",
      description: "Pagamento de fatura cartão",
      amount: -500.4,
      type: "DEBIT",
      category: "Credit card payment",
    };
    const regA = await request(app)
      .post("/api/open-finance/connections")
      .set("Authorization", `Bearer ${a.token}`)
      .send({ itemId: "item-nubank-01", syncDays: 90, syncCreditCards: true });
    expect(regA.status).toBe(201);
    expect(regA.body.syncSummary.linkedInvoicePayments).toBe(1);

    // 2 regular bank movements + the single bill payment (manual, now tied to the bank debit)
    let txsA = await Transaction.find({}).lean();
    expect(txsA.length).toBe(3);
    const billA = txsA.find((t) => String(t._id) === String(payA.body.transaction._id));
    expect(billA.externalId).toBe("pluggy:tx-bill-a");
    expect(billA.value).toBe(500); // keeps what the person registered

    // Re-sync stays idempotent
    await request(app)
      .post(`/api/open-finance/connections/${regA.body.connection._id}/sync`)
      .set("Authorization", `Bearer ${a.token}`)
      .send({});
    txsA = await Transaction.find({}).lean();
    expect(txsA.length).toBe(3);

    // B) Bank debit imported first, then the person taps "Pagar fatura"
    await clearTestDb();
    mockPluggyState.extraBankTx = {
      id: "tx-bill-b",
      accountId: "acc-bank-01",
      date: "2026-11-06T12:00:00.000Z",
      description: "PAGTO FATURA CARTAO",
      amount: -300,
      type: "DEBIT",
      category: "",
    };
    const b = await createAuthSession("bill-b@example.com");
    const regB = await request(app)
      .post("/api/open-finance/connections")
      .set("Authorization", `Bearer ${b.token}`)
      .send({ itemId: "item-nubank-01", syncDays: 90, syncCreditCards: true });
    expect(regB.status).toBe(201);
    const before = await Transaction.countDocuments({});
    const imported = await Transaction.findOne({ externalId: "pluggy:tx-bill-b" }).lean();
    expect(imported.approvalStatus).toBe("pending"); // no category from the bank

    const cardB = await createManualCardWithPurchase(b.token, 300, "2026-10-12");
    const payB = await request(app)
      .post(`/api/cards/${cardB.cardId}/invoice/pay`)
      .set("Authorization", `Bearer ${b.token}`)
      .send({ year: cardB.billing.firstBillingYear, month: cardB.billing.firstBillingMonth, paidAt: "2026-11-05", syncWallet: true });
    expect(payB.status).toBe(200);
    expect(payB.body.linkedExistingTransaction).toBe(true);
    expect(String(payB.body.payment.transactionId)).toBe(String(imported._id));
    expect(await Transaction.countDocuments({})).toBe(before);

    const linked = await Transaction.findById(imported._id).lean();
    expect(linked.approvalStatus).toBe("approved");
    expect(String(linked.cardId)).toBe(String(cardB.cardId));

    // Unrelated debits are never linked: different amount creates its own expense
    const cardC = await createManualCardWithPurchase(b.token, 999, "2026-10-12");
    const payC = await request(app)
      .post(`/api/cards/${cardC.cardId}/invoice/pay`)
      .set("Authorization", `Bearer ${b.token}`)
      .send({ year: cardC.billing.firstBillingYear, month: cardC.billing.firstBillingMonth, paidAt: "2026-11-05", syncWallet: true });
    expect(payC.body.linkedExistingTransaction).toBe(false);
    expect(await Transaction.countDocuments({})).toBe(before + 1);
  });
  it("waits for the bank refresh to finish before importing, so new movements and payments really arrive", async () => {
    const { token } = await createAuthSession("refresh@example.com");
    const reg = await request(app)
      .post("/api/open-finance/connections")
      .set("Authorization", `Bearer ${token}`)
      .send({ itemId: "item-nubank-01", syncDays: 90, syncCreditCards: true });
    expect(reg.status).toBe(201);
    const before = await Transaction.countDocuments({});

    // A new purchase exists at the bank, but Pluggy only has it after the refresh finishes
    mockPluggyState.txAfterRefresh = {
      id: "tx-bank-fresh",
      accountId: "acc-bank-01",
      date: "2026-12-15T12:00:00.000Z",
      description: "Padaria Pão Quente",
      amount: -18.5,
      type: "DEBIT",
      category: "Groceries",
    };

    const sync = await request(app)
      .post(`/api/open-finance/connections/${reg.body.connection._id}/sync`)
      .set("Authorization", `Bearer ${token}`)
      .send({ days: 90, triggerRefresh: true });
    expect(sync.status).toBe(200);
    expect(sync.body.refreshing).toBe(true);
    expect(sync.body.syncSummary.importedTransactions).toBe(0); // old data: nothing new yet

    const listing = await request(app).get("/api/open-finance/connections").set("Authorization", `Bearer ${token}`);
    expect(listing.body.connections[0].refreshing).toBe(true);

    await require("../src/controllers/openFinance.controller")._webhookInternals.waitForIdle();

    expect(mockPluggyState.patchCalls).toBe(1);
    expect(await Transaction.countDocuments({})).toBe(before + 1);
    expect(await Transaction.exists({ externalId: "pluggy:tx-bank-fresh" })).toBeTruthy();

    const after = await request(app).get("/api/open-finance/connections").set("Authorization", `Bearer ${token}`);
    expect(after.body.connections[0].refreshing).toBe(false);

    // A second tap right away does not hammer Pluggy (it limits refreshes per item)
    const again = await request(app)
      .post(`/api/open-finance/connections/${reg.body.connection._id}/sync`)
      .set("Authorization", `Bearer ${token}`)
      .send({ days: 90, triggerRefresh: true });
    expect(again.body.refreshing).toBe(false);
    expect(mockPluggyState.patchCalls).toBe(1);
  });
});
