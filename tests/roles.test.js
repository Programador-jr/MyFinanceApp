const request = require("supertest");
const { startTestDb, clearTestDb, stopTestDb } = require("./setup");

let app;
let User;

beforeAll(async () => {
  await startTestDb();
  app = require("../src/app");
  User = require("../src/models/User");
});

beforeEach(async () => {
  await clearTestDb();
});

afterAll(async () => {
  await stopTestDb();
});

async function registerAndLogin({ name, email, inviteCode }) {
  const password = "Password1";
  const reg = await request(app)
    .post("/api/auth/register")
    .send({ name, email, password, ...(inviteCode ? { inviteCode } : {}) });
  expect([200, 201]).toContain(reg.status);
  const login = await request(app).post("/api/auth/login").send({ email, password });
  expect(login.status).toBe(200);
  return { token: login.body.token, user: login.body.user };
}

async function relogin(email) {
  const login = await request(app).post("/api/auth/login").send({ email, password: "Password1" });
  return login.body.token;
}

async function setupFamily() {
  const owner = await registerAndLogin({ name: "Titular", email: "owner@roles.test" });
  const invite = await request(app).get("/api/family/invite-code").set("Authorization", `Bearer ${owner.token}`);
  const admin = await registerAndLogin({ name: "Admin", email: "admin@roles.test", inviteCode: invite.body.inviteCode });
  const member = await registerAndLogin({ name: "Membro", email: "member@roles.test", inviteCode: invite.body.inviteCode });
  const promote = await request(app)
    .patch(`/api/family/members/${admin.user.id}/role`)
    .set("Authorization", `Bearer ${owner.token}`)
    .send({ role: "admin" });
  expect(promote.status).toBe(200);
  admin.token = await relogin("admin@roles.test");
  return { owner, admin, member };
}

const tx = (token, body) =>
  request(app)
    .post("/api/transactions")
    .set("Authorization", `Bearer ${token}`)
    .send({ type: "expense", value: 50, category: "Mercado", group: "variable", date: "2026-12-10", ...body });

describe("Family roles: owner (Titular), admin and member have distinct powers", () => {
  it("lets a member record and change only their own transactions", async () => {
    const { owner, admin, member } = await setupFamily();
    const ownerTx = await tx(owner.token, { description: "Feira do titular" });
    const memberTx = await tx(member.token, { description: "Lanche" });
    expect(ownerTx.status).toBe(201);
    expect(memberTx.status).toBe(201);

    const ownerTxId = ownerTx.body._id || ownerTx.body.transaction?._id;
    const memberTxId = memberTx.body._id || memberTx.body.transaction?._id;

    const editOthers = await request(app)
      .put(`/api/transactions/${ownerTxId}`)
      .set("Authorization", `Bearer ${member.token}`)
      .send({ value: 1 });
    expect(editOthers.status).toBe(403);
    expect(editOthers.body.code).toBe("ROLE_FORBIDDEN");

    const deleteOthers = await request(app)
      .delete(`/api/transactions/${ownerTxId}`)
      .set("Authorization", `Bearer ${member.token}`);
    expect(deleteOthers.status).toBe(403);

    const editOwn = await request(app)
      .put(`/api/transactions/${memberTxId}`)
      .set("Authorization", `Bearer ${member.token}`)
      .send({ value: 60 });
    expect(editOwn.status).toBe(200);

    // An admin may fix anyone's transaction
    const adminEdit = await request(app)
      .put(`/api/transactions/${memberTxId}`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ value: 65 });
    expect(adminEdit.status).toBe(200);
  });

  it("keeps the shared plan (bills, cards, budgets, categories, boxes) with the owner and admins", async () => {
    const { owner, admin, member } = await setupFamily();
    const bill = {
      name: "Internet",
      accountType: "fixed",
      installmentValue: 120,
      firstDueDate: "2026-12-20",
      category: "Casa",
    };

    const memberBill = await request(app).post("/api/accounts").set("Authorization", `Bearer ${member.token}`).send(bill);
    expect(memberBill.status).toBe(403);
    const memberCategory = await request(app)
      .post("/api/categories")
      .set("Authorization", `Bearer ${member.token}`)
      .send({ name: "Pets", type: "expense" });
    expect(memberCategory.status).toBe(403);
    const memberBox = await request(app).post("/api/boxes").set("Authorization", `Bearer ${member.token}`).send({ name: "Viagem" });
    expect(memberBox.status).toBe(403);

    const adminBill = await request(app).post("/api/accounts").set("Authorization", `Bearer ${admin.token}`).send(bill);
    expect(adminBill.status).toBe(201);
    const ownerCategory = await request(app)
      .post("/api/categories")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ name: "Pets", type: "expense" });
    expect(ownerCategory.status).toBe(201);

    // Everyone can still see the plan
    const memberList = await request(app).get("/api/accounts").set("Authorization", `Bearer ${member.token}`);
    expect(memberList.status).toBe(200);
  });

  it("leaves family settings and roles to the owner, and shows each user what they may do", async () => {
    const { owner, admin, member } = await setupFamily();

    const adminRename = await request(app)
      .patch("/api/family/name")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ name: "Casa Nova" });
    expect(adminRename.status).toBe(403);

    const adminPromote = await request(app)
      .patch(`/api/family/members/${member.user.id}/role`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ role: "admin" });
    expect(adminPromote.status).toBe(403);

    // Admins can invite people
    const adminInvite = await request(app).get("/api/family/invite-code").set("Authorization", `Bearer ${admin.token}`);
    expect(adminInvite.status).toBe(200);
    const memberInvite = await request(app).get("/api/family/invite-code").set("Authorization", `Bearer ${member.token}`);
    expect(memberInvite.status).toBe(403);

    const ownerRename = await request(app)
      .patch("/api/family/name")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ name: "Casa Nova" });
    expect(ownerRename.status).toBe(200);

    const memberView = await request(app).get("/api/family").set("Authorization", `Bearer ${member.token}`);
    expect(memberView.body.permissions["plan.manage"]).toBe(false);
    expect(memberView.body.permissions["transactions.editAny"]).toBe(false);
    const adminView = await request(app).get("/api/family").set("Authorization", `Bearer ${admin.token}`);
    expect(adminView.body.permissions["plan.manage"]).toBe(true);
    expect(adminView.body.permissions["family.roles"]).toBe(false);
    expect((await User.findById(owner.user.id)).familyRole).toBe("owner");
  });
});
