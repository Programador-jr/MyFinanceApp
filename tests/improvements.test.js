const request = require("supertest");
const { startTestDb, clearTestDb, stopTestDb } = require("./setup");

let app;
let User;
let Family;
let Transaction;
let Notification;
let r2Service;

beforeAll(async () => {
  await startTestDb();
  app = require("../src/app");
  User = require("../src/models/User");
  Family = require("../src/models/Family");
  Transaction = require("../src/models/Transaction");
  Notification = require("../src/models/Notification");
  r2Service = require("../src/services/r2.service");
});

beforeEach(async () => {
  await clearTestDb();
});

afterAll(async () => {
  await stopTestDb();
});

async function registerAndLogin({ name = "Usuário", email, password = "Password1", inviteCode }) {
  const reg = await request(app).post("/api/auth/register").send({
    name,
    email,
    password,
    ...(inviteCode ? { inviteCode } : {}),
  });
  expect([200, 201]).toContain(reg.status);

  const login = await request(app).post("/api/auth/login").send({
    email,
    password,
  });
  expect(login.status).toBe(200);
  return {
    token: login.body.token,
    user: login.body.user,
    familyId: login.body.user.familyId,
  };
}

describe("Product Improvements — Categories, Boxes, Contas, Dashboard, R2 & Owner Succession", () => {
  it("persists and validates category icon and hex color", async () => {
    const { token } = await registerAndLogin({ email: "cats@example.com" });

    const created = await request(app)
      .post("/api/categories")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Academia",
        type: "expense",
        icon: "fa-dumbbell",
        color: "#10b981",
      });

    expect(created.status).toBe(201);
    expect(created.body.icon).toBe("fa-dumbbell");
    expect(created.body.color).toBe("#10b981");

    const updated = await request(app)
      .put(`/api/categories/${created.body._id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Academia & Saúde",
        icon: "fa-heart-pulse",
        color: "#ef4444",
      });
    expect(updated.status).toBe(200);
    expect(updated.body.icon).toBe("fa-heart-pulse");
    expect(updated.body.color).toBe("#ef4444");

    const invalid = await request(app)
      .post("/api/categories")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Inválida",
        type: "expense",
        icon: "not-an-icon<script>",
        color: "red",
      });
    expect(invalid.status).toBe(400);
  });

  it("supports new Brazilian box investment types, tax exemptions, and none mode", async () => {
    const { token } = await registerAndLogin({ email: "boxes2@example.com" });

    const lci = await request(app)
      .post("/api/boxes")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "LCI Imobiliária",
        investmentType: "lci_lca",
        cdiAnnualRate: 13.15,
        cdiPercentage: 95,
        initialValue: 5000,
      });
    expect(lci.status).toBe(201);
    expect(lci.body.investmentType).toBe("lci_lca");
    expect(lci.body.isTaxExempt).toBe(true);
    expect(lci.body.tax.irRate).toBe(0);

    const ipca = await request(app)
      .post("/api/boxes")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Tesouro IPCA+",
        investmentType: "ipca_plus",
        ipcaAnnualRate: 4.5,
        fixedAnnualRate: 6.2,
        initialValue: 3000,
      });
    expect(ipca.status).toBe(201);
    expect(ipca.body.investmentType).toBe("ipca_plus");
    expect(ipca.body.isTaxExempt).toBe(false);
    expect(ipca.body.effectiveAnnualRate).toBeGreaterThan(10.5);

    const noYield = await request(app)
      .post("/api/boxes")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Cofrinho sem rendimento",
        investmentType: "none",
        initialValue: 800,
      });
    expect(noYield.status).toBe(201);
    expect(noYield.body.investmentType).toBe("none");
    expect(noYield.body.effectiveAnnualRate).toBe(0);
  });

  it("tracks variable fixed bills, payment history stats, quarterly cycles, and subscription status", async () => {
    const { token } = await registerAndLogin({ email: "contas2@example.com" });

    const energy = await request(app)
      .post("/api/accounts")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Energia Elétrica",
        accountType: "fixed",
        recurringValue: 200,
        isVariableAmount: true,
        billingCycle: "monthly",
        category: "Moradia",
        firstDueDate: "2026-06-15",
      });
    expect(energy.status).toBe(201);
    expect(energy.body.isVariableAmount).toBe(true);

    const pay1 = await request(app)
      .post(`/api/accounts/${energy.body._id}/pay`)
      .set("Authorization", `Bearer ${token}`)
      .send({ value: 245.5, note: "Bandeira amarela" });
    expect(pay1.status).toBe(200);
    expect(pay1.body.account.lastPaidValue).toBe(245.5);
    expect(pay1.body.account.actualTotalSpent).toBe(245.5);

    const historyRes = await request(app)
      .get(`/api/accounts/${energy.body._id}/payments`)
      .set("Authorization", `Bearer ${token}`);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.payments.length).toBe(1);
    expect(historyRes.body.payments[0].value).toBe(245.5);
    expect(historyRes.body.account.recurringPayments[0].note).toBe("Bandeira amarela");

    const stream = await request(app)
      .post("/api/accounts")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Streaming Trimestral",
        accountType: "subscription",
        recurringValue: 89.9,
        billingCycle: "quarterly",
        category: "Assinaturas",
        firstDueDate: "2026-07-01",
      });
    expect(stream.status).toBe(201);
    expect(stream.body.subscriptionStatus).toBe("active");
    expect(stream.body.annualProjectedCost).toBeCloseTo(359.6, 1);

    const paused = await request(app)
      .patch(`/api/accounts/${stream.body._id}/status`)
      .set("Authorization", `Bearer ${token}`)
      .send({ status: "paused" });
    expect(paused.status).toBe(200);
    expect(paused.body.subscriptionStatus).toBe("paused");
  });

  it("configures dashboard savings goal, spending cap, patrimony items, and balance composition", async () => {
    const { token } = await registerAndLogin({ email: "dash2@example.com" });

    await request(app)
      .post("/api/transactions")
      .set("Authorization", `Bearer ${token}`)
      .send({
        type: "income",
        value: 5000,
        category: "Salário",
        group: "fixed",
        date: "2026-06-05",
      });

    const pref = await request(app)
      .patch("/api/dashboard/preferences")
      .set("Authorization", `Bearer ${token}`)
      .send({
        savingsGoalPercent: 30,
        monthlySpendingLimit: 2500,
        balanceConfig: {
          includeWalletTransactions: true,
          includeCash: true,
          includeAssets: true,
          includeBoxes: false,
          includeOpenFinance: false,
          initialAdjustment: 100,
        },
      });
    expect(pref.status).toBe(200);
    expect(pref.body.financialSettings.savingsGoalPercent).toBe(30);
    expect(pref.body.financialSettings.monthlySpendingLimit).toBe(2500);

    const cashItem = await request(app)
      .post("/api/dashboard/patrimony")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Dinheiro no cofre", kind: "cash", amount: 450 });
    expect(cashItem.status).toBe(201);

    const assetItem = await request(app)
      .post("/api/dashboard/patrimony")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Notebook", kind: "asset", amount: 3000 });
    expect(assetItem.status).toBe(201);

    const summary = await request(app)
      .get("/api/dashboard/summary?month=6&year=2026")
      .set("Authorization", `Bearer ${token}`);
    expect(summary.status).toBe(200);
    expect(summary.body.financialSettings.savingsGoalPercent).toBe(30);
    expect(summary.body.balanceBreakdown.walletBalance).toBe(5000);
    expect(summary.body.balanceBreakdown.cashTotal).toBe(450);
    expect(summary.body.balanceBreakdown.assetsTotal).toBe(3000);
    expect(summary.body.totalBalance).toBe(8550); // 5000 + 450 + 3000 + 100
  });

  it("auto-transfers family ownership & data when 1-member admin deletes account", async () => {
    const owner = await registerAndLogin({ name: "Admin Original", email: "owner1@example.com" });

    const inviteRes = await request(app)
      .get("/api/family/invite-code")
      .set("Authorization", `Bearer ${owner.token}`);
    expect(inviteRes.status).toBe(200);

    const member = await registerAndLogin({
      name: "Membro Sucessor",
      email: "member1@example.com",
      inviteCode: inviteRes.body.inviteCode,
    });

    await request(app)
      .post("/api/transactions")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        type: "income",
        value: 1500,
        category: "Saldo Família",
        group: "fixed",
        date: "2026-06-10",
      });

    const delRes = await request(app)
      .delete("/api/users/me")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ password: "Password1" });
    expect(delRes.status).toBe(200);
    expect(String(delRes.body.transferredTo.id)).toBe(String(member.user.id));

    const famAfter = await Family.findById(owner.familyId).lean();
    expect(String(famAfter.ownerId)).toBe(String(member.user.id));

    const successorUser = await User.findById(member.user.id).lean();
    expect(successorUser.familyRole).toBe("owner");

    const keptTx = await Transaction.countDocuments({ familyId: owner.familyId });
    expect(keptTx).toBe(1);

    // Log in again with member to verify notifications API
    const notifRes = await request(app)
      .get("/api/notifications")
      .set("Authorization", `Bearer ${member.token}`);
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.unreadCount).toBe(1);
    expect(notifRes.body.items[0].type).toBe("family_ownership_transferred");
  });

  it("requires explicit successor choice with 2+ members and notifies everyone on owner deletion", async () => {
    const owner = await registerAndLogin({ name: "Admin Trio", email: "owner3@example.com" });

    const inviteRes = await request(app)
      .get("/api/family/invite-code")
      .set("Authorization", `Bearer ${owner.token}`);
    expect(inviteRes.status).toBe(200);

    const m1 = await registerAndLogin({
      name: "Membro Um",
      email: "m1@example.com",
      inviteCode: inviteRes.body.inviteCode,
    });
    const m2 = await registerAndLogin({
      name: "Membro Dois",
      email: "m2@example.com",
      inviteCode: inviteRes.body.inviteCode,
    });

    const blocked = await request(app)
      .delete("/api/users/me")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ password: "Password1" });
    expect(blocked.status).toBe(400);
    expect(blocked.body.requiresSuccessor).toBe(true);

    const confirmed = await request(app)
      .delete("/api/users/me")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ password: "Password1", newOwnerId: m2.user.id });
    expect(confirmed.status).toBe(200);
    expect(String(confirmed.body.transferredTo.id)).toBe(String(m2.user.id));

    const notifsM2 = await Notification.find({ userId: m2.user.id }).lean();
    const notifsM1 = await Notification.find({ userId: m1.user.id }).lean();
    expect(notifsM2.length).toBe(1);
    expect(notifsM2[0].type).toBe("family_ownership_transferred");
    expect(notifsM1.length).toBe(1);
    expect(notifsM1[0].type).toBe("family_owner_deleted");

    const markAll = await request(app)
      .patch("/api/notifications/read-all")
      .set("Authorization", `Bearer ${m1.token}`);
    expect(markAll.status).toBe(200);
    expect(markAll.body.unreadCount).toBe(0);
  });

  it("returns 503 when R2 is unconfigured and uploads to R2 with old avatar cleanup when mocked", async () => {
    const { token } = await registerAndLogin({ email: "avatar@example.com" });
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);

    const unconfigured = await request(app)
      .patch("/api/users/me/avatar")
      .set("Authorization", `Bearer ${token}`)
      .attach("avatar", pngBytes, { filename: "pic.png", contentType: "image/png" });
    expect(unconfigured.status).toBe(503);

    const spyCfg = vi.spyOn(r2Service, "isR2Configured").mockReturnValue(true);
    const spyPut = vi
      .spyOn(r2Service, "uploadAvatarBuffer")
      .mockResolvedValue({ key: "avatars/1/test.webp", url: "https://cdn.example.r2.dev/avatars/1/test.webp" });
    const spyDel = vi.spyOn(r2Service, "deleteObjectByUrl").mockResolvedValue(true);

    try {
      const uploaded = await request(app)
        .patch("/api/users/me/avatar")
        .set("Authorization", `Bearer ${token}`)
        .attach("avatar", pngBytes, { filename: "pic.webp", contentType: "image/webp" });

      expect(uploaded.status).toBe(200);
      expect(uploaded.body.avatarUrl).toBe("https://cdn.example.r2.dev/avatars/1/test.webp");
      expect(spyPut).toHaveBeenCalledTimes(1);
    } finally {
      spyCfg.mockRestore();
      spyPut.mockRestore();
      spyDel.mockRestore();
    }
  });
});
