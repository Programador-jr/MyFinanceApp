const { parseDateSafe, addMonthsClamped } = require("./dates");
const { round2 } = require("./money");

/**
 * Contas (parceladas, assinaturas e fixas) vencidas e a vencer nos próximos
 * `daysAhead` dias, com base em datas UTC.
 */
function buildDueAlerts(accounts, now = new Date(), daysAhead = 5) {
  const startToday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0)
  );
  const fiveDaysAhead = new Date(startToday.getTime() + daysAhead * 24 * 60 * 60 * 1000);

  const overdue = [];
  const upcoming = [];

  for (const acc of accounts) {
    const type = String(acc.accountType || "installment").toLowerCase();
    if (
      (type === "subscription" || type === "fixed") &&
      acc.subscriptionStatus &&
      acc.subscriptionStatus !== "active"
    ) {
      continue;
    }
    if (type === "installment" && (acc.paidInstallments || 0) >= (acc.installments || 1)) {
      continue;
    }

    let dueDate = parseDateSafe(acc.nextDueDate);
    if (!dueDate && acc.firstDueDate) {
      dueDate =
        type === "installment"
          ? addMonthsClamped(acc.firstDueDate, acc.paidInstallments || 0)
          : parseDateSafe(acc.firstDueDate);
    }
    if (!dueDate) continue;

    const dueDayUtc = new Date(
      Date.UTC(dueDate.getUTCFullYear(), dueDate.getUTCMonth(), dueDate.getUTCDate(), 0, 0, 0, 0)
    );
    const diffDays = Math.round((dueDayUtc.getTime() - startToday.getTime()) / (24 * 60 * 60 * 1000));
    const amount = round2(
      type === "installment"
        ? acc.installmentValue
        : acc.recurringValue || acc.installmentValue || 0
    );

    const entry = {
      id: acc._id,
      name: acc.name,
      accountType: type,
      dueDate: dueDate.toISOString(),
      daysUntilDue: diffDays,
      amount,
      category: acc.category || "",
    };

    if (dueDayUtc < startToday) {
      overdue.push(entry);
    } else if (dueDayUtc <= fiveDaysAhead) {
      upcoming.push(entry);
    }
  }

  overdue.sort((a, b) => a.daysUntilDue - b.daysUntilDue);
  upcoming.sort((a, b) => a.daysUntilDue - b.daysUntilDue);

  return { overdue, upcoming };
}

module.exports = { buildDueAlerts };
