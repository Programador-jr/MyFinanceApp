const request = require("supertest");
const { startTestDb, clearTestDb, stopTestDb } = require("./setup");

let app;
let Box;
let BoxTransaction;
let Transaction;

beforeAll(async () => {
  await startTestDb();
  app = require("../src/app");
  Box = require("../src/models/Box");
  BoxTransaction = require("../src/models/BoxTransaction");
  Transaction = require("../src/models/Transaction");
});

beforeEach(async () => {
  await clearTestDb();
});

afterAll(async () => {
  await stopTestDb();
});

async function createAuthSession(email = "fin@example.com") {
  await request(app).post("/api/auth/register").send({
    name: "Financeiro",
    email,
    password: "Password1",
  });
  const login = await request(app).post("/api/auth/login").send({
    email,
    password: "Password1",
  });
  return { token: login.body.token, user: login.body.user };
}

describe("Phases 2, 3 & 4 — Financial Integrity, Performance & New Features", () => {
  it("prevents duplicate automatic yields under concurrent GET /api/boxes and exposes box statement", async () => {
    const { token } = await createAuthSession("boxes@example.com");

    const created = await request(app)
      .post("/api/boxes")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "CDB 110%",
        investmentType: "cdb_cdi",
        autoCdi: false,
        cdiAnnualRate: 12,
        cdiPercentage: 110,
        autoYieldToWallet: true,
        initialValue: 10000,
      });

    expect(created.status).toBe(201);

    const fiveDaysAgo = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000);
    await Box.updateOne(
      { _id: created.body._id },
      { $set: { lastYieldAppliedAt: fiveDaysAgo, firstContributionAt: fiveDaysAgo } }
    );

    const results = await Promise.all([
      request(app).get("/api/boxes").set("Authorization", `Bearer ${token}`),
      request(app).get("/api/boxes").set("Authorization", `Bearer ${token}`),
      request(app).get("/api/boxes").set("Authorization", `Bearer ${token}`),
    ]);

    results.forEach((r) => expect(r.status).toBe(200));

    const yieldTxs = await BoxTransaction.find({ boxId: created.body._id, type: "yield" });
    expect(yieldTxs.length).toBe(1);

    const walletYieldTxs = await Transaction.find({ boxId: created.body._id, type: "income" });
    expect(walletYieldTxs.length).toBe(1);

    const statement = await request(app)
      .get(`/api/boxes/${created.body._id}/transactions`)
      .set("Authorization", `Bearer ${token}`);
    expect(statement.status).toBe(200);
    expect(statement.body.transactions.length).toBe(2);
  });

  it("prevents concurrent withdrawals from overdrawing a box", async () => {
    const { token } = await createAuthSession("withdraw@example.com");

    const created = await request(app)
      .post("/api/boxes")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Viagem", investmentType: "none", initialValue: 500 });
    expect(created.status).toBe(201);

    const [r1, r2] = await Promise.all([
      request(app)
        .post(`/api/boxes/${created.body._id}/move`)
        .set("Authorization", `Bearer ${token}`)
        .send({ type: "out", value: 400 }),
      request(app)
        .post(`/api/boxes/${created.body._id}/move`)
        .set("Authorization", `Bearer ${token}`)
        .send({ type: "out", value: 400 }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 400]);

    const box = await Box.findById(created.body._id);
    expect(box.currentValue).toBe(100);
  });

  it("clamps month overflow on account due dates, advances installment nextDueDate, and links payments", async () => {
    const { token } = await createAuthSession("accounts@example.com");

    const created = await request(app)
      .post("/api/accounts")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Notebook",
        accountType: "installment",
        installmentValue: 500,
        installments: 3,
        firstDueDate: "2026-01-31",
        category: "Eletrônicos",
      });

    expect(created.status).toBe(201);
    expect(created.body.nextDueDate.slice(0, 10)).toBe("2026-01-31");

    const pay = await request(app)
      .post(`/api/accounts/${created.body._id}/pay`)
      .set("Authorization", `Bearer ${token}`)
      .send({ date: "2026-01-31" });

    expect(pay.status).toBe(200);
    expect(pay.body.account.paidInstallments).toBe(1);
    expect(pay.body.account.nextDueDate.slice(0, 10)).toBe("2026-02-28");
    expect(String(pay.body.transaction.accountId)).toBe(String(created.body._id));

    const payments = await request(app)
      .get(`/api/accounts/${created.body._id}/payments`)
      .set("Authorization", `Bearer ${token}`);
    expect(payments.status).toBe(200);
    expect(payments.body.payments.length).toBe(1);

    const annual = await request(app)
      .post("/api/accounts")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Domínio Anual",
        accountType: "subscription",
        billingCycle: "annual",
        recurringValue: 120,
        firstDueDate: "2026-03-10",
        category: "Serviços",
      });
    expect(annual.status).toBe(201);

    const firstAnnualPay = await request(app)
      .post(`/api/accounts/${annual.body._id}/pay`)
      .set("Authorization", `Bearer ${token}`)
      .send({ date: "2026-03-10" });
    expect(firstAnnualPay.status).toBe(200);

    const secondAnnualPaySameYear = await request(app)
      .post(`/api/accounts/${annual.body._id}/pay`)
      .set("Authorization", `Bearer ${token}`)
      .send({ date: "2026-04-10" });
    expect(secondAnnualPaySameYear.status).toBe(400);
  });

  it("handles regex-safe categories, updates type, propagates renames, and guards deletion", async () => {
    const { token } = await createAuthSession("cats@example.com");

    const created = await request(app)
      .post("/api/categories")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Mercado (SP)+", type: "expense" });
    expect(created.status).toBe(201);

    const changeType = await request(app)
      .put(`/api/categories/${created.body._id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Mercado (SP)+", type: "income" });
    expect(changeType.status).toBe(200);
    expect(changeType.body.type).toBe("income");

    await request(app)
      .put(`/api/categories/${created.body._id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Mercado (SP)+", type: "expense" });

    await request(app)
      .post("/api/transactions")
      .set("Authorization", `Bearer ${token}`)
      .send({
        type: "expense",
        value: 250,
        category: "Mercado (SP)+",
        group: "variable",
        date: "2026-07-10",
      });

    const renamed = await request(app)
      .put(`/api/categories/${created.body._id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Supermercado" });
    expect(renamed.status).toBe(200);

    const txAfterRename = await Transaction.findOne({ category: "Supermercado" });
    expect(txAfterRename).toBeTruthy();

    const delBlocked = await request(app)
      .delete(`/api/categories/${created.body._id}`)
      .set("Authorization", `Bearer ${token}`);
    expect(delBlocked.status).toBe(400);
  });

  it("supports budgets, aggregated 1-call dashboard with due & budget alerts, pagination, and bulk CSV import", async () => {
    const { token } = await createAuthSession("dash@example.com");

    const bulk1 = await request(app)
      .post("/api/transactions/bulk")
      .set("Authorization", `Bearer ${token}`)
      .send({
        skipDuplicates: true,
        transactions: [
          { type: "income", value: 5000, category: "Salário", group: "fixed", date: "2026-08-05", description: "Salário" },
          { type: "expense", value: 900, category: "Alimentação", group: "variable", date: "2026-08-10", description: "Mercado" },
          { type: "expense", value: 900, category: "Alimentação", group: "variable", date: "2026-08-10", description: "Mercado" },
          { type: "expense", value: 250, category: "Alimentação", group: "variable", date: "2026-08-12", description: "Padaria" },
        ],
      });
    expect(bulk1.status).toBe(201);
    expect(bulk1.body.importedCount).toBe(3);
    expect(bulk1.body.skippedCount).toBe(1);

    const paged = await request(app)
      .get("/api/transactions?page=1&limit=2&type=expense")
      .set("Authorization", `Bearer ${token}`);
    expect(paged.status).toBe(200);
    expect(paged.body.transactions.length).toBe(2);
    expect(paged.body.pagination.total).toBe(2);

    const budget = await request(app)
      .post("/api/budgets")
      .set("Authorization", `Bearer ${token}`)
      .send({ category: "Alimentação", monthlyLimit: 1000, alertThreshold: 80 });
    expect(budget.status).toBe(201);

    const budgetStatus = await request(app)
      .get("/api/budgets/status?year=2026&month=8")
      .set("Authorization", `Bearer ${token}`);
    expect(budgetStatus.status).toBe(200);
    expect(budgetStatus.body.items[0].spent).toBe(1150);
    expect(budgetStatus.body.items[0].status).toBe("exceeded");
    expect(budgetStatus.body.summary.exceededCount).toBe(1);

    await request(app)
      .post("/api/accounts")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Internet",
        accountType: "fixed",
        recurringValue: 110,
        firstDueDate: "2025-01-10",
        category: "Moradia",
      });

    const dash = await request(app)
      .get("/api/dashboard/summary?year=2026&month=8")
      .set("Authorization", `Bearer ${token}`);
    expect(dash.status).toBe(200);
    expect(dash.body.income).toBe(5000);
    expect(dash.body.expense).toBe(1150);
    expect(dash.body.balance).toBe(3850);
    expect(dash.body.totalBalance).toBe(3850);
    expect(dash.body.budgetAlerts.length).toBe(1);
    expect(dash.body.dueAlerts.overdue.length).toBe(1);
    expect(dash.body.latestTransactions.length).toBe(3);
    expect(dash.body.monthlyFlow.length).toBeGreaterThanOrEqual(2);
  });

  it("supports listing all installments and paying specific or reverse (back-to-front) installments", async () => {
    const { token } = await createAuthSession("installments@example.com");

    const created = await request(app)
      .post("/api/accounts")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Gazin - Celular",
        accountType: "installment",
        installmentValue: 218.95,
        downPayment: 222,
        installments: 11,
        paidInstallments: 4,
        firstDueDate: "2026-05-12",
        category: "Crediário",
      });

    expect(created.status).toBe(201);
    expect(created.body.paidInstallmentNumbers).toEqual([1, 2, 3, 4]);
    expect(created.body.nextDueDate.slice(0, 10)).toBe("2026-09-12");

    // 1) Pay from back-to-front (order: "desc") with early-payment discount
    const payLast = await request(app)
      .post(`/api/accounts/${created.body._id}/pay`)
      .set("Authorization", `Bearer ${token}`)
      .send({ order: "desc", value: 195.5, date: "2026-08-20" });

    expect(payLast.status).toBe(200);
    expect(payLast.body.paidInstallmentNumber).toBe(11);
    expect(payLast.body.paymentValue).toBe(195.5);
    expect(payLast.body.account.paidInstallments).toBe(5);
    expect(payLast.body.account.paidInstallmentNumbers).toEqual([1, 2, 3, 4, 11]);
    // Earliest unpaid installment is still #5 -> nextDueDate remains 2026-09-12
    expect(payLast.body.account.nextDueDate.slice(0, 10)).toBe("2026-09-12");
    expect(payLast.body.transaction.description).toContain("Parcela 11/11");

    // 2) Duplicate payment of installment #11 is rejected
    const duplicate = await request(app)
      .post(`/api/accounts/${created.body._id}/pay`)
      .set("Authorization", `Bearer ${token}`)
      .send({ installmentNumber: 11 });
    expect(duplicate.status).toBe(400);

    // 3) Pay a specific installment (#7)
    const paySpecific = await request(app)
      .post(`/api/accounts/${created.body._id}/pay`)
      .set("Authorization", `Bearer ${token}`)
      .send({ installmentNumber: 7, date: "2026-08-21" });
    expect(paySpecific.status).toBe(200);
    expect(paySpecific.body.paidInstallmentNumber).toBe(7);
    expect(paySpecific.body.account.paidInstallmentNumbers).toEqual([1, 2, 3, 4, 7, 11]);

    // 4) List full installment schedule
    const schedule = await request(app)
      .get(`/api/accounts/${created.body._id}/installments`)
      .set("Authorization", `Bearer ${token}`);
    expect(schedule.status).toBe(200);
    expect(schedule.body.installments.length).toBe(11);
    const inst5 = schedule.body.installments.find((i) => i.number === 5);
    const inst10 = schedule.body.installments.find((i) => i.number === 10);
    const inst11 = schedule.body.installments.find((i) => i.number === 11);
    expect(inst5.isNext).toBe(true);
    expect(inst10.isLastOpen).toBe(true);
    expect(inst11.isPaid).toBe(true);
    expect(inst11.paidValue).toBe(195.5);
  });

  it("supports credit cards, automatic billing cycle placement, installment invoices, limit release, and duplicate-safe payment", async () => {
    const { token } = await createAuthSession("cards@example.com");

    const cardRes = await request(app)
      .post("/api/cards")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Nubank Ultravioleta",
        brand: "mastercard",
        last4: "4821",
        color: "violet",
        limit: 5000,
        closingDay: 25,
        dueDay: 5,
        defaultCategory: "Cartão de Crédito",
      });

    expect(cardRes.status).toBe(201);
    const cardId = cardRes.body._id;

    // Purchase BEFORE closingDay (Aug 10 < 25) => closes Aug 25, due Sep 05 => invoice 2026-09
    const p1 = await request(app)
      .post(`/api/cards/${cardId}/purchases`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        description: "Supermercado",
        category: "Alimentação",
        totalAmount: 450,
        installments: 1,
        purchaseDate: "2026-08-10",
      });
    expect(p1.status).toBe(201);
    expect(p1.body.firstBillingYear).toBe(2026);
    expect(p1.body.firstBillingMonth).toBe(9);

    // Purchase ON/AFTER closingDay (Aug 26 >= 25) => closes Sep 25, due Oct 05 => 3x starting 2026-10
    const p2 = await request(app)
      .post(`/api/cards/${cardId}/purchases`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        description: "Passagem Aérea",
        category: "Viagem",
        totalAmount: 1000,
        installments: 3,
        purchaseDate: "2026-08-26",
      });
    expect(p2.status).toBe(201);
    expect(p2.body.firstBillingYear).toBe(2026);
    expect(p2.body.firstBillingMonth).toBe(10);

    // Check card list in Sep 2026: total used = 1450, Sep invoice = 450
    const listSep = await request(app)
      .get("/api/cards?year=2026&month=9")
      .set("Authorization", `Bearer ${token}`);
    expect(listSep.status).toBe(200);
    expect(listSep.body.cards[0].usedLimit).toBe(1450);
    expect(listSep.body.cards[0].availableLimit).toBe(3550);
    expect(listSep.body.cards[0].invoice.total).toBe(450);

    // Pay Sep 2026 invoice => creates wallet expense & releases R$ 450 of limit
    const paySep = await request(app)
      .post(`/api/cards/${cardId}/invoice/pay`)
      .set("Authorization", `Bearer ${token}`)
      .send({ year: 2026, month: 9, paidAt: "2026-09-04", syncWallet: true });
    expect(paySep.status).toBe(200);
    expect(paySep.body.payment.amount).toBe(450);
    expect(String(paySep.body.transaction.cardId)).toBe(String(cardId));

    // Duplicate payment rejected
    const dupPay = await request(app)
      .post(`/api/cards/${cardId}/invoice/pay`)
      .set("Authorization", `Bearer ${token}`)
      .send({ year: 2026, month: 9 });
    expect(dupPay.status).toBe(400);

    // Check Dec 2026 (3rd installment with exact rounding cent: 333.34) and updated usedLimit = 1000
    const invDec = await request(app)
      .get(`/api/cards/${cardId}/invoice?year=2026&month=12`)
      .set("Authorization", `Bearer ${token}`);
    expect(invDec.status).toBe(200);
    expect(invDec.body.card.usedLimit).toBe(1000);
    expect(invDec.body.invoice.items.length).toBe(1);
    expect(invDec.body.invoice.items[0].installmentNumber).toBe(3);
    expect(invDec.body.invoice.items[0].amount).toBe(333.34);
  });

  it("supports recurring incomes, 1-click receipt into wallet, and detailed box statement with running balance", async () => {
    const { token } = await createAuthSession("recurring@example.com");

    const recCreate = await request(app)
      .post("/api/recurring-incomes")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Salário CLT",
        amount: 6500,
        category: "Salário",
        frequency: "monthly",
        nextReceiptDate: "2026-08-31",
      });
    expect(recCreate.status).toBe(201);

    const recList = await request(app)
      .get("/api/recurring-incomes")
      .set("Authorization", `Bearer ${token}`);
    expect(recList.status).toBe(200);
    expect(recList.body.summary.monthlyProjectedTotal).toBe(6500);

    const received = await request(app)
      .post(`/api/recurring-incomes/${recCreate.body._id}/receive`)
      .set("Authorization", `Bearer ${token}`)
      .send({ amount: 6850, date: "2026-08-31", note: "Com bônus" });
    expect(received.status).toBe(200);
    expect(received.body.transaction.type).toBe("income");
    expect(received.body.transaction.value).toBe(6850);
    expect(received.body.recurringIncome.receivedCount).toBe(1);
    // Clamped month advance: Aug 31 + 1 month => Sep 30
    expect(received.body.recurringIncome.nextReceiptDate.slice(0, 10)).toBe("2026-09-30");

    // Detailed box statement with running balanceAfter & summary
    const box = await request(app)
      .post("/api/boxes")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Reserva", investmentType: "none", initialValue: 1000 });
    expect(box.status).toBe(201);

    await request(app)
      .post(`/api/boxes/${box.body._id}/move`)
      .set("Authorization", `Bearer ${token}`)
      .send({ type: "in", value: 500 });

    await request(app)
      .post(`/api/boxes/${box.body._id}/move`)
      .set("Authorization", `Bearer ${token}`)
      .send({ type: "out", value: 200 });

    const stmt = await request(app)
      .get(`/api/boxes/${box.body._id}/transactions`)
      .set("Authorization", `Bearer ${token}`);
    expect(stmt.status).toBe(200);
    expect(stmt.body.summary.totalDeposited).toBe(1500);
    expect(stmt.body.summary.totalWithdrawn).toBe(200);
    expect(stmt.body.summary.counts.in).toBe(2);
    expect(stmt.body.summary.counts.out).toBe(1);
    expect(stmt.body.transactions[0].balanceAfter).toBe(1300);

    const onlyOut = await request(app)
      .get(`/api/boxes/${box.body._id}/transactions?type=out`)
      .set("Authorization", `Bearer ${token}`);
    expect(onlyOut.status).toBe(200);
    expect(onlyOut.body.transactions.length).toBe(1);
    expect(onlyOut.body.transactions[0].type).toBe("out");
  });
});
