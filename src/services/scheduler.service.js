const notificationService = require("./notification.service");
const pluggyService = require("./pluggy.service");

const HOUR_MS = 60 * 60 * 1000;
const INTERVAL_MS = Math.max(5 * 60 * 1000, Number(process.env.SCHEDULER_INTERVAL_MS || HOUR_MS));

let timer = null;
let running = false;

async function tick() {
  if (running) return;
  running = true;
  try {
    const notif = await notificationService.runAllFamiliesChecks();
    if (notif.created) {
      console.log(`[scheduler] ${notif.created} notificação(ões) criada(s) em ${notif.families} família(s)`);
    }

    // Com webhook configurado a sincronização de reserva é rara (24 h);
    // sem webhook ela é a forma principal de atualizar (6 h).
    const cfg = pluggyService.getConfig();
    const openFinance = require("../controllers/openFinance.controller");
    const maxAgeHours = cfg.webhookUrl ? 24 : 6;
    const sync = await openFinance.syncStaleConnections({ maxAgeHours });
    if (sync.synced) console.log(`[scheduler] ${sync.synced} conexão(ões) Open Finance sincronizada(s)`);
  } catch (err) {
    console.warn("[scheduler] falha na rodada:", err?.message || err);
  } finally {
    running = false;
  }
}

async function registerPluggyWebhook() {
  try {
    const result = await pluggyService.ensureWebhook();
    if (result.status !== "skipped") console.log(`[pluggy] webhook: ${result.status}`);
  } catch (err) {
    console.warn("[pluggy] não foi possível registrar o webhook:", err?.message || err);
  }
}

function start() {
  if (timer || process.env.NODE_ENV === "test" || process.env.DISABLE_SCHEDULER === "1") return;
  registerPluggyWebhook();
  // Primeira rodada pouco depois do boot, para não competir com a inicialização.
  const first = setTimeout(tick, 60 * 1000);
  first.unref?.();
  timer = setInterval(tick, INTERVAL_MS);
  timer.unref?.();
}

function stop() {
  if (timer) clearInterval(timer);
  timer = null;
}

module.exports = { start, stop, tick };
