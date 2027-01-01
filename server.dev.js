require("dotenv").config();

// Force isolated development demo mode (NEVER touches production MongoDB Atlas)
process.env.NODE_ENV = "development";
process.env.DEV_DEMO_MODE = "1";
process.env.API_URL = "/api";
delete process.env.MAIL_USER;
delete process.env.MAIL_PASS;

if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = "dev-demo-local-secret-change-in-production";
}

const os = require("node:os");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const connectDB = require("./src/config/database");
const { DEV_DEMO_CREDENTIALS, seedDevDemoData } = require("./src/utils/devDemoSeed");

const PORT = Number(process.env.PORT) || 5000;

function getLocalNetworkIps() {
  const interfaces = os.networkInterfaces();
  const ips = [];
  for (const entries of Object.values(interfaces)) {
    for (const info of entries || []) {
      if ((info.family === "IPv4" || info.family === 4) && !info.internal && info.address) {
        ips.push(info.address);
      }
    }
  }
  return [...new Set(ips)];
}

async function main() {
  const mongod = await MongoMemoryServer.create();
  process.env.MONGO_URI = mongod.getUri();
  delete process.env.MONGO_URI_DIRECT;
  delete process.env.DB_NAME;

  await connectDB();
  await seedDevDemoData();

  const app = require("./src/app");

  const server = app.listen(PORT, () => {
    console.log("");
    console.log("MyFinance (MODO DEVELOPMENT / TESTE ISOLADO) rodando:");
    console.log(`  Local:        http://localhost:${PORT}`);
    getLocalNetworkIps().forEach((ip) => {
      console.log(`  Rede:         http://${ip}:${PORT}`);
    });
    console.log(`  Login:        http://localhost:${PORT}/login.html`);
    console.log("");
    console.log("  Perfis de teste (banco em memória — seus dados reais NÃO são alterados):");
    console.log(`    • Owner:    ${DEV_DEMO_CREDENTIALS.owner.email}  /  ${DEV_DEMO_CREDENTIALS.owner.password}`);
    console.log(`    • Membro:   ${DEV_DEMO_CREDENTIALS.member.email}  /  ${DEV_DEMO_CREDENTIALS.member.password}`);
    console.log("    • Ou clique em \"Entrar com perfil de teste\" na tela de login.");
    console.log("");
  });

  server.on("error", async (err) => {
    if (err && err.code === "EADDRINUSE") {
      console.error(`Erro: a porta ${PORT} já está em uso. Encerre o servidor atual antes de rodar npm run dev:demo.`);
    } else {
      console.error("Erro ao iniciar servidor de desenvolvimento:", err);
    }
    await mongoose.disconnect().catch(() => {});
    await mongod.stop().catch(() => {});
    process.exit(1);
  });

  const shutdown = async () => {
    console.log("\nEncerrando servidor de teste...");
    server.close(async () => {
      await mongoose.disconnect().catch(() => {});
      await mongod.stop().catch(() => {});
      process.exit(0);
    });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("Falha ao iniciar modo dev:demo:", err);
  process.exit(1);
});
