const request = require("supertest");
const { startTestDb, clearTestDb, stopTestDb } = require("./setup");

let app;
let User;
let Family;

beforeAll(async () => {
  await startTestDb();
  app = require("../src/app");
  User = require("../src/models/User");
  Family = require("../src/models/Family");
});

beforeEach(async () => {
  await clearTestDb();
});

afterAll(async () => {
  await stopTestDb();
});

async function registerAndLogin({ name, email, password, inviteCode } = {}) {
  const reg = await request(app)
    .post("/api/auth/register")
    .send({
      name: name || "Alice",
      email: email || "alice@example.com",
      password: password || "SenhaForte1",
      ...(inviteCode ? { inviteCode } : {}),
    });

  expect(reg.status).toBe(201);

  const login = await request(app)
    .post("/api/auth/login")
    .send({
      email: email || "alice@example.com",
      password: password || "SenhaForte1",
    });

  expect(login.status).toBe(200);
  return {
    token: login.body.token,
    user: login.body.user,
    familyId: reg.body.familyId,
  };
}

describe("Unified App (Frontend + API) & Phase 1 Security Hardening", () => {
  it("serves frontend pages, runtime /config.js pointing to /api, security headers, and /api/health", async () => {
    const home = await request(app).get("/");
    expect(home.status).toBe(200);
    expect(home.headers["content-security-policy"]).toBeTruthy();
    expect(home.headers["x-content-type-options"]).toBe("nosniff");
    expect(home.headers["x-powered-by"]).toBeUndefined();

    const cfg = await request(app).get("/config.js");
    expect(cfg.status).toBe(200);
    expect(cfg.text).toContain('window.__API_URL__ = "/api"');

    const budgetsPage = await request(app).get("/budgets.html");
    expect(budgetsPage.status).toBe(200);

    const cardsPage = await request(app).get("/cards.html");
    expect(cardsPage.status).toBe(200);

    const openFinancePage = await request(app).get("/open-finance.html");
    expect(openFinancePage.status).toBe(200);
    expect(openFinancePage.headers["content-security-policy"]).toContain("https://cdn.pluggy.ai");
    expect(openFinancePage.headers["content-security-policy"]).toContain("https://connect.pluggy.ai");

    const loginPage = await request(app).get("/login.html");
    expect(loginPage.status).toBe(200);

    const privacyPage = await request(app).get("/privacidade.html");
    expect(privacyPage.status).toBe(200);
    expect(privacyPage.text).toContain("LGPD");

    const termsPage = await request(app).get("/termos.html");
    expect(termsPage.status).toBe(200);
    expect(termsPage.text).toContain("Termos de Uso");

    const health = await request(app).get("/api/health");
    expect(health.status).toBe(200);
    expect(health.body.status).toBe("ok");
    expect(health.body.database).toBe("connected");
  });

  it("enforces password policy and email normalization on register and login", async () => {
    const weak = await request(app).post("/api/auth/register").send({
      name: "Bob",
      email: "BOB@Example.com",
      password: "weak",
    });
    expect(weak.status).toBe(400);

    const ok = await request(app).post("/api/auth/register").send({
      name: "Bob",
      email: "  BOB@Example.com  ",
      password: "Password1",
    });
    expect(ok.status).toBe(201);

    const duplicate = await request(app).post("/api/auth/register").send({
      name: "Bob 2",
      email: "bob@example.com",
      password: "Password1",
    });
    expect(duplicate.status).toBe(400);

    const login = await request(app).post("/api/auth/login").send({
      email: "BOB@EXAMPLE.COM",
      password: "Password1",
    });
    expect(login.status).toBe(200);
    expect(login.body.user.email).toBe("bob@example.com");
  });

  it("blocks NoSQL operator injection in reset-password and hashes tokens in DB", async () => {
    await registerAndLogin({ email: "victim@example.com" });

    const forgot = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "victim@example.com" });
    expect(forgot.status).toBe(200);

    const userInDb = await User.findOne({ email: "victim@example.com" }).select("+resetPasswordToken");
    expect(userInDb.resetPasswordToken).toMatch(/^[a-f0-9]{64}$/);

    const exploit = await request(app)
      .post("/api/auth/reset-password")
      .send({ token: { $ne: null }, password: "HackedPass1" });
    expect(exploit.status).toBe(400);
  });

  it("returns uniform error messages to prevent email enumeration on login and forgot-password", async () => {
    await registerAndLogin({ email: "exists@example.com" });

    const wrongUser = await request(app)
      .post("/api/auth/login")
      .send({ email: "nope@example.com", password: "Password1" });
    const wrongPass = await request(app)
      .post("/api/auth/login")
      .send({ email: "exists@example.com", password: "WrongPassword1" });

    expect(wrongUser.status).toBe(400);
    expect(wrongPass.status).toBe(400);
    expect(wrongUser.body.error).toBe(wrongPass.body.error);

    const forgotExisting = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "exists@example.com" });
    const forgotMissing = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "missing@example.com" });

    expect(forgotExisting.body.message).toBe(forgotMissing.body.message);
  });

  it("revokes old JWT tokens after password change and returns a fresh valid token", async () => {
    const { token: oldToken } = await registerAndLogin({ email: "carlos@example.com" });

    const change = await request(app)
      .patch("/api/users/me/password")
      .set("Authorization", `Bearer ${oldToken}`)
      .send({ currentPassword: "SenhaForte1", newPassword: "NovaSenha2" });

    expect(change.status).toBe(200);
    expect(change.body.token).toBeTruthy();

    const oldSessionCheck = await request(app)
      .get("/api/users/me")
      .set("Authorization", `Bearer ${oldToken}`);
    expect(oldSessionCheck.status).toBe(401);

    const newSessionCheck = await request(app)
      .get("/api/users/me")
      .set("Authorization", `Bearer ${change.body.token}`);
    expect(newSessionCheck.status).toBe(200);
  });

  it("immediately blocks a removed family member even with an unexpired JWT", async () => {
    const owner = await registerAndLogin({ name: "Owner", email: "owner@example.com" });
    const family = await Family.findById(owner.familyId);

    const member = await registerAndLogin({
      name: "Member",
      email: "member@example.com",
      inviteCode: family.inviteCode,
    });

    const before = await request(app)
      .get("/api/transactions")
      .set("Authorization", `Bearer ${member.token}`);
    expect(before.status).toBe(200);

    const remove = await request(app)
      .delete(`/api/family/members/${member.user.id}`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(remove.status).toBe(200);

    const after = await request(app)
      .get("/api/transactions")
      .set("Authorization", `Bearer ${member.token}`);
    expect(after.status).toBe(403);
  });

  it("blocks mass assignment and cross-tenant hijacking on PUT /api/transactions/:id", async () => {
    const famA = await registerAndLogin({ name: "FamA", email: "a@example.com" });
    const famB = await registerAndLogin({ name: "FamB", email: "b@example.com" });

    const created = await request(app)
      .post("/api/transactions")
      .set("Authorization", `Bearer ${famA.token}`)
      .send({
        type: "expense",
        value: 100,
        category: "Mercado",
        group: "variable",
        date: "2026-06-15",
      });
    expect(created.status).toBe(201);

    const badValue = await request(app)
      .put(`/api/transactions/${created.body._id}`)
      .set("Authorization", `Bearer ${famA.token}`)
      .send({ value: -500 });
    expect(badValue.status).toBe(400);

    const hijack = await request(app)
      .put(`/api/transactions/${created.body._id}`)
      .set("Authorization", `Bearer ${famA.token}`)
      .send({ familyId: famB.familyId, value: 120 });
    expect(hijack.status).toBe(200);
    expect(String(hijack.body.familyId)).toBe(String(famA.familyId));
    expect(hijack.body.value).toBe(120);
  });

  it("returns 400 for invalid ObjectId params and rejects SVG avatar uploads", async () => {
    const owner = await registerAndLogin({ email: "svg@example.com" });

    const badId = await request(app)
      .get("/api/transactions/not-an-object-id")
      .set("Authorization", `Bearer ${owner.token}`);
    expect(badId.status).toBe(400);

    const svgUpload = await request(app)
      .patch("/api/users/me/avatar")
      .set("Authorization", `Bearer ${owner.token}`)
      .attach("avatar", Buffer.from("<svg><script>alert(1)</script></svg>"), {
        filename: "evil.svg",
        contentType: "image/svg+xml",
      });
    expect(svgUpload.status).toBe(400);
  });

  it("blocks dev-demo-login unless NODE_ENV=development and DEV_DEMO_MODE=1, and blocks it in production", async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevDemo = process.env.DEV_DEMO_MODE;
    try {
      delete process.env.DEV_DEMO_MODE;
      const offCfg = await request(app).get("/config.json");
      expect(offCfg.body.devDemo).toBe(false);
      const offRes = await request(app).post("/api/auth/dev-demo-login").send({});
      expect(offRes.status).toBe(404);

      process.env.NODE_ENV = "production";
      process.env.DEV_DEMO_MODE = "1";
      const prodRes = await request(app).post("/api/auth/dev-demo-login").send({});
      expect(prodRes.status).toBe(404);

      process.env.NODE_ENV = "development";
      process.env.DEV_DEMO_MODE = "1";
      const devCfg = await request(app).get("/config.json");
      expect(devCfg.body.devDemo).toBe(true);
      const devRes = await request(app).post("/api/auth/dev-demo-login").send({ profile: "owner" });
      expect(devRes.status).toBe(200);
      expect(devRes.body.user.email).toBe("demo@myfinance.app");
      expect(devRes.body.token).toBeTruthy();
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevDemo === undefined) delete process.env.DEV_DEMO_MODE;
      else process.env.DEV_DEMO_MODE = prevDemo;
    }
  });
});
