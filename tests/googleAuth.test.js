const crypto = require("crypto");
const request = require("supertest");
const { startTestDb, clearTestDb, stopTestDb } = require("./setup");

let app;
let User;
let Family;
let Box;
let googleAuthService;

const TEST_CLIENT_ID = "1234567890-testclient.apps.googleusercontent.com";

function toBase64Url(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), "utf8");
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function createSignedGoogleJwt({ privateKey, kid = "test-kid-1", payload }) {
  const header = { alg: "RS256", typ: "JWT", kid };
  const headerPart = toBase64Url(JSON.stringify(header));
  const payloadPart = toBase64Url(JSON.stringify(payload));
  const signingInput = `${headerPart}.${payloadPart}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(privateKey);
  return `${signingInput}.${toBase64Url(signature)}`;
}

beforeAll(async () => {
  await startTestDb();
  app = require("../src/app");
  User = require("../src/models/User");
  Family = require("../src/models/Family");
  Box = require("../src/models/Box");
  googleAuthService = require("../src/services/googleAuth.service");
});

beforeEach(async () => {
  await clearTestDb();
  googleAuthService.__setTokenVerifierForTests(null);
  googleAuthService.__setAccessTokenVerifierForTests(null);
  googleAuthService.__clearJwksCacheForTests();
  process.env.GOOGLE_CLIENT_ID = TEST_CLIENT_ID;
});

afterAll(async () => {
  delete process.env.GOOGLE_CLIENT_ID;
  googleAuthService.__setTokenVerifierForTests(null);
  googleAuthService.__setAccessTokenVerifierForTests(null);
  await stopTestDb();
});

describe("Google Identity Services RS256 token verification", () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const publicJwk = { ...publicKey.export({ format: "jwk" }), kid: "test-kid-1", use: "sig", alg: "RS256" };
  const jwksProvider = async () => [publicJwk];

  it("verifies a validly signed RS256 Google ID token", async () => {
    const now = Math.floor(Date.now() / 1000);
    const token = createSignedGoogleJwt({
      privateKey,
      payload: {
        iss: "https://accounts.google.com",
        aud: TEST_CLIENT_ID,
        sub: "google-sub-001",
        email: "Maria.Silva@gmail.com",
        email_verified: true,
        name: "Maria Silva",
        picture: "https://lh3.googleusercontent.com/a/photo-1",
        iat: now - 10,
        exp: now + 3600,
      },
    });

    const profile = await googleAuthService.verifyGoogleIdToken(token, {
      clientId: TEST_CLIENT_ID,
      jwksProvider,
    });

    expect(profile).toMatchObject({
      sub: "google-sub-001",
      email: "maria.silva@gmail.com",
      emailVerified: true,
      name: "Maria Silva",
      picture: "https://lh3.googleusercontent.com/a/photo-1",
    });
  });

  it("rejects wrong audience, expired token, tampered signature, and unverified email", async () => {
    const now = Math.floor(Date.now() / 1000);

    const wrongAud = createSignedGoogleJwt({
      privateKey,
      payload: {
        iss: "https://accounts.google.com",
        aud: "other-client.apps.googleusercontent.com",
        sub: "sub-1",
        email: "a@gmail.com",
        email_verified: true,
        exp: now + 3600,
      },
    });
    await expect(
      googleAuthService.verifyGoogleIdToken(wrongAud, { clientId: TEST_CLIENT_ID, jwksProvider })
    ).rejects.toMatchObject({ statusCode: 401 });

    const expired = createSignedGoogleJwt({
      privateKey,
      payload: {
        iss: "https://accounts.google.com",
        aud: TEST_CLIENT_ID,
        sub: "sub-2",
        email: "b@gmail.com",
        email_verified: true,
        exp: now - 300,
      },
    });
    await expect(
      googleAuthService.verifyGoogleIdToken(expired, { clientId: TEST_CLIENT_ID, jwksProvider })
    ).rejects.toMatchObject({ statusCode: 401 });

    const unverified = createSignedGoogleJwt({
      privateKey,
      payload: {
        iss: "https://accounts.google.com",
        aud: TEST_CLIENT_ID,
        sub: "sub-3",
        email: "c@gmail.com",
        email_verified: false,
        exp: now + 3600,
      },
    });
    await expect(
      googleAuthService.verifyGoogleIdToken(unverified, { clientId: TEST_CLIENT_ID, jwksProvider })
    ).rejects.toMatchObject({ statusCode: 401 });

    const valid = createSignedGoogleJwt({
      privateKey,
      payload: {
        iss: "https://accounts.google.com",
        aud: TEST_CLIENT_ID,
        sub: "sub-4",
        email: "d@gmail.com",
        email_verified: true,
        exp: now + 3600,
      },
    });
    const tampered = `${valid.slice(0, -4)}AAAA`;
    await expect(
      googleAuthService.verifyGoogleIdToken(tampered, { clientId: TEST_CLIENT_ID, jwksProvider })
    ).rejects.toMatchObject({ statusCode: 401 });
  });
});

describe("POST /api/auth/google & Google Sign-In headers/config", () => {
  it("exposes GOOGLE_CLIENT_ID in /config.js and sets GIS-compatible CSP and COOP headers", async () => {
    const cfg = await request(app).get("/config.js");
    expect(cfg.status).toBe(200);
    expect(cfg.text).toContain(`window.__MF_GOOGLE_CLIENT_ID__ = "${TEST_CLIENT_ID}"`);

    const loginPage = await request(app).get("/login.html");
    expect(loginPage.status).toBe(200);
    expect(loginPage.headers["cross-origin-opener-policy"]).toBe("same-origin-allow-popups");
    expect(loginPage.headers["content-security-policy"]).toContain("https://accounts.google.com");
    expect(loginPage.headers["content-security-policy"]).toContain("https://lh3.googleusercontent.com");
    expect(loginPage.text).toContain("googleLoginBtn");
    expect(loginPage.text).toContain("js/googleAuth.js");

    const registerPage = await request(app).get("/register.html");
    expect(registerPage.status).toBe(200);
    expect(registerPage.text).toContain("googleRegisterBtn");
  });

  it("returns 503 when GOOGLE_CLIENT_ID is not configured", async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    const res = await request(app)
      .post("/api/auth/google")
      .send({ credential: "x".repeat(40) });

    expect(res.status).toBe(503);
    expect(res.body.error).toMatch(/Google/i);
  });

  it("creates a new Google user with family and emergency box, and guards password login", async () => {
    googleAuthService.__setTokenVerifierForTests(async () => ({
      sub: "g-user-101",
      email: "joao.google@gmail.com",
      emailVerified: true,
      name: "João Google",
      picture: "https://lh3.googleusercontent.com/a/joao",
    }));

    const res = await request(app)
      .post("/api/auth/google")
      .send({ credential: "fake-valid-google-credential-token" });

    expect(res.status).toBe(200);
    expect(res.body.isNewUser).toBe(true);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user).toMatchObject({
      name: "João Google",
      email: "joao.google@gmail.com",
      familyRole: "owner",
      emailVerified: true,
      avatarUrl: "https://lh3.googleusercontent.com/a/joao",
      googleLinked: true,
    });

    const family = await Family.findById(res.body.user.familyId);
    expect(family).toBeTruthy();
    expect(String(family.ownerId)).toBe(String(res.body.user.id));

    const emergencyBox = await Box.findOne({ familyId: family._id, isEmergency: true });
    expect(emergencyBox).toBeTruthy();

    // Authenticated request works with returned token
    const me = await request(app)
      .get("/api/users/me")
      .set("Authorization", `Bearer ${res.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.googleLinked).toBe(true);

    // Local password login explains it is a Google account
    const passLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "joao.google@gmail.com", password: "AnyPassword1" });
    expect(passLogin.status).toBe(400);
    expect(passLogin.body.error).toMatch(/Google/i);

    // Google-only user can delete account by confirming email
    const badDelete = await request(app)
      .delete("/api/users/me")
      .set("Authorization", `Bearer ${res.body.token}`)
      .send({ password: "wrong-value" });
    expect(badDelete.status).toBe(400);

    const okDelete = await request(app)
      .delete("/api/users/me")
      .set("Authorization", `Bearer ${res.body.token}`)
      .send({ password: "joao.google@gmail.com" });
    expect(okDelete.status).toBe(200);
  });

  it("links an existing email/password user on first Google sign-in without duplicating", async () => {
    const reg = await request(app).post("/api/auth/register").send({
      name: "Ana Costa",
      email: "ana@gmail.com",
      password: "SenhaForte1",
    });
    expect(reg.status).toBe(201);

    googleAuthService.__setTokenVerifierForTests(async () => ({
      sub: "g-ana-202",
      email: "ana@gmail.com",
      emailVerified: true,
      name: "Ana Google",
      picture: "https://lh3.googleusercontent.com/a/ana",
    }));

    const res = await request(app)
      .post("/api/auth/google")
      .send({ credential: "fake-valid-google-credential-token" });

    expect(res.status).toBe(200);
    expect(res.body.isNewUser).toBe(false);
    expect(res.body.user.email).toBe("ana@gmail.com");
    expect(res.body.user.emailVerified).toBe(true);
    expect(res.body.user.googleLinked).toBe(true);

    const count = await User.countDocuments({ email: "ana@gmail.com" });
    expect(count).toBe(1);
  });

  it("joins an existing family when registering via Google with a valid inviteCode", async () => {
    const ownerReg = await request(app).post("/api/auth/register").send({
      name: "Dono Familia",
      email: "owner@example.com",
      password: "SenhaForte1",
    });
    const family = await Family.findById(ownerReg.body.familyId);

    googleAuthService.__setTokenVerifierForTests(async () => ({
      sub: "g-member-303",
      email: "membro@gmail.com",
      emailVerified: true,
      name: "Membro Google",
      picture: null,
    }));

    const badInvite = await request(app)
      .post("/api/auth/google")
      .send({ credential: "fake-valid-google-credential-token", inviteCode: "INVALID1" });
    expect(badInvite.status).toBe(400);

    const okInvite = await request(app)
      .post("/api/auth/google")
      .send({ credential: "fake-valid-google-credential-token", inviteCode: family.inviteCode });
    expect(okInvite.status).toBe(200);
    expect(okInvite.body.isNewUser).toBe(true);
    expect(String(okInvite.body.user.familyId)).toBe(String(family._id));
    expect(okInvite.body.user.familyRole).toBe("member");
  });

  it("verifies Google OAuth2 accessToken via tokeninfo + userinfo and rejects wrong aud", async () => {
    const validFetch = async (url) => {
      if (url.includes("tokeninfo")) {
        return {
          ok: true,
          json: async () => ({
            aud: TEST_CLIENT_ID,
            sub: "g-oauth-909",
            email: "lucas.oauth@gmail.com",
            email_verified: "true",
            expires_in: "3500",
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          sub: "g-oauth-909",
          email: "lucas.oauth@gmail.com",
          email_verified: true,
          name: "Lucas OAuth",
          picture: "https://lh3.googleusercontent.com/a/lucas",
        }),
      };
    };

    const profile = await googleAuthService.verifyGoogleAccessToken("ya29.fake-access-token-1234567890", {
      clientId: TEST_CLIENT_ID,
      fetchFn: validFetch,
    });
    expect(profile).toMatchObject({
      sub: "g-oauth-909",
      email: "lucas.oauth@gmail.com",
      name: "Lucas OAuth",
      picture: "https://lh3.googleusercontent.com/a/lucas",
    });

    const wrongAudFetch = async () => ({
      ok: true,
      json: async () => ({
        aud: "other-app.apps.googleusercontent.com",
        sub: "g-oauth-909",
        expires_in: "3500",
      }),
    });
    await expect(
      googleAuthService.verifyGoogleAccessToken("ya29.fake-access-token-1234567890", {
        clientId: TEST_CLIENT_ID,
        fetchFn: wrongAudFetch,
      })
    ).rejects.toMatchObject({ statusCode: 401 });

    googleAuthService.__setAccessTokenVerifierForTests(async () => ({
      sub: "g-oauth-777",
      email: "paula.oauth@gmail.com",
      emailVerified: true,
      name: "Paula OAuth",
      picture: "https://lh3.googleusercontent.com/a/paula",
    }));

    const res = await request(app)
      .post("/api/auth/google")
      .send({ accessToken: "ya29.fake-access-token-1234567890" });
    expect(res.status).toBe(200);
    expect(res.body.isNewUser).toBe(true);
    expect(res.body.user.email).toBe("paula.oauth@gmail.com");
    expect(res.body.user.googleLinked).toBe(true);
  });
});
