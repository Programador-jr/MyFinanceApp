require("dotenv").config();
const os = require("node:os");
const app = require("./src/app");
const connectDB = require("./src/config/database");

const PORT = Number(process.env.PORT) || 5000;
const RAW_IP = String(process.env.IP_ADDRESS || process.env.IP_ADRESS || "auto").trim();
const AUTO_HOST_VALUES = new Set(["", "auto", "0.0.0.0", "::", "*"]);

function getLocalNetworkIps() {
  const interfaces = os.networkInterfaces();
  const ips = [];

  for (const entries of Object.values(interfaces)) {
    for (const info of entries || []) {
      const isIPv4 = info.family === "IPv4" || info.family === 4;
      if (isIPv4 && !info.internal && info.address) {
        ips.push(info.address);
      }
    }
  }

  return [...new Set(ips)];
}

function logStartupUrls(port, boundHost = null) {
  const localUrl = `http://localhost:${port}`;
  console.log(`MyFinance (App + API) rodando:`);

  if (boundHost && !AUTO_HOST_VALUES.has(boundHost.toLowerCase())) {
    console.log(`  Endereço: http://${boundHost}:${port}`);
    console.log(`  API:      http://${boundHost}:${port}/api`);
    return;
  }

  console.log(`  Local:    ${localUrl}`);
  const networkIps = getLocalNetworkIps();
  networkIps.forEach((ip) => {
    console.log(`  Rede:     http://${ip}:${port}`);
  });
  console.log(`  API:      ${localUrl}/api`);
}

if (require.main === module) {
  if (process.env.MONGO_URI) {
    connectDB()
      .then(() => {
        console.log("MongoDB conectado com sucesso");
        require("./src/services/scheduler.service").start();
      })
      .catch((err) => {
        console.error("Initial MongoDB connection failed:", err.message);
      });
  } else {
    console.warn("Aviso: MONGO_URI não configurado no .env. Rotas /api exigirão MongoDB.");
  }

  const useAutoHost = AUTO_HOST_VALUES.has(RAW_IP.toLowerCase());
  let server;

  if (useAutoHost) {
    // Bind only by PORT (dual-stack all interfaces): works on localhost AND current LAN IP automatically
    server = app.listen(PORT, () => logStartupUrls(PORT));
  } else {
    server = app.listen(PORT, RAW_IP, () => logStartupUrls(PORT, RAW_IP));
    server.on("error", (err) => {
      if (err && err.code === "EADDRNOTAVAIL") {
        console.warn(`IP_ADDRESS (${RAW_IP}) indisponível nesta rede. Alternando para modo automático na porta ${PORT}.`);
        server = app.listen(PORT, () => logStartupUrls(PORT));
        return;
      }
      throw err;
    });
  }

  // Hosts like ShardCloud stop the container with SIGTERM on restart/deploy
  const shutdown = (signal) => {
    console.log(`${signal} recebido, encerrando...`);
    require("./src/services/scheduler.service").stop();
    server.close(() => {
      require("mongoose")
        .disconnect()
        .catch(() => {})
        .finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 8000).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

module.exports = app;
