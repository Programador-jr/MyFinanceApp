const router = require("express").Router();
const mongoose = require("mongoose");
const { rateLimit } = require("express-rate-limit");

const connectDB = require("../config/database");

const authRoutes = require("./auth.routes");
const userRoutes = require("./user.routes");
const transactionRoutes = require("./transaction.routes");
const boxRoutes = require("./box.routes");
const accountRoutes = require("./account.routes");
const dashboardRoutes = require("./dashboard.routes");
const categoryRoutes = require("./category.routes");
const familyRoutes = require("./family.routes");
const budgetRoutes = require("./budget.routes");
const cardRoutes = require("./card.routes");
const recurringIncomeRoutes = require("./recurringIncome.routes");
const openFinanceRoutes = require("./openFinance.routes");
const notificationRoutes = require("./notification.routes");

const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.AUTH_RATE_LIMIT_MAX || 30),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === "test" && process.env.ENABLE_TEST_RATE_LIMIT !== "1",
  message: { error: "Muitas tentativas. Aguarde alguns minutos e tente novamente." },
});

// Liveness check without DB dependency
router.get("/", (req, res) => {
  res.status(200).json({
    status: "ok",
    service: "MyFinance API",
  });
});

// Deep health check
router.get("/health", async (req, res) => {
  let dbStatus = mongoose.connection.readyState === 1 ? "connected" : "disconnected";
  if (dbStatus !== "connected" && process.env.MONGO_URI) {
    try {
      await connectDB();
      dbStatus = mongoose.connection.readyState === 1 ? "connected" : "disconnected";
    } catch {
      dbStatus = "error";
    }
  }

  const healthy = dbStatus === "connected";
  return res.status(healthy ? 200 : 503).json({
    status: healthy ? "ok" : "degraded",
    service: "MyFinance API",
    database: dbStatus,
    uptimeSeconds: Math.floor(process.uptime()),
  });
});

// Ensure DB connection for all API business routes
router.use(async (req, res, next) => {
  try {
    await connectDB();
    return next();
  } catch (err) {
    console.error("MongoDB connection error:", err);
    return res.status(503).json({
      error: "Database unavailable",
    });
  }
});

router.use("/auth", authRateLimiter, authRoutes);
router.use("/users", userRoutes);
router.use("/transactions", transactionRoutes);
router.use("/categories", categoryRoutes);
router.use("/boxes", boxRoutes);
router.use("/accounts", accountRoutes);
router.use("/dashboard", dashboardRoutes);
router.use("/family", familyRoutes);
router.use("/budgets", budgetRoutes);
router.use("/cards", cardRoutes);
router.use("/recurring-incomes", recurringIncomeRoutes);
router.use("/open-finance", openFinanceRoutes);
router.use("/notifications", notificationRoutes);

router.use((req, res) => {
  return res.status(404).json({ error: "Rota da API não encontrada" });
});

module.exports = router;
