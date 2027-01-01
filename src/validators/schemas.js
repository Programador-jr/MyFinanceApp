const { z } = require("zod");
const { validatePasswordPolicy } = require("../utils/security");

const passwordPolicySchema = z
  .string({ error: "Senha é obrigatória" })
  .min(8, "A senha deve ter no mínimo 8 caracteres")
  .max(128, "Senha muito longa")
  .refine((val) => validatePasswordPolicy(val).isValid, {
    message: "A senha deve ter no mínimo 8 caracteres, uma letra maiúscula e um número",
  });

const emailSchema = z
  .string({ error: "E-mail é obrigatório" })
  .trim()
  .toLowerCase()
  .email("E-mail inválido")
  .max(160, "E-mail muito longo");

const optionalNullableString = (maxLen = 200) =>
  z
    .string()
    .trim()
    .max(maxLen)
    .nullable()
    .optional()
    .transform((v) => (v === null || v === undefined ? "" : v));

const registerSchema = z.object({
  name: z
    .string({ error: "Nome é obrigatório" })
    .trim()
    .min(2, "Nome deve ter no mínimo 2 caracteres")
    .max(60, "Nome muito longo"),
  email: emailSchema,
  password: passwordPolicySchema,
  inviteCode: z
    .string()
    .trim()
    .max(32)
    .nullable()
    .optional()
    .transform((v) => (v ? v.toUpperCase() : "")),
});

const loginSchema = z.object({
  email: emailSchema,
  password: z.string({ error: "Senha é obrigatória" }).min(1, "Senha é obrigatória").max(128),
});

const googleAuthSchema = z
  .object({
    credential: z
      .string()
      .trim()
      .min(20, "Credencial do Google inválida")
      .max(8192, "Credencial do Google inválida")
      .optional(),
    accessToken: z
      .string()
      .trim()
      .min(20, "Token do Google inválido")
      .max(8192, "Token do Google inválido")
      .optional(),
    inviteCode: z
      .string()
      .trim()
      .max(32)
      .nullable()
      .optional()
      .transform((v) => (v ? v.toUpperCase() : "")),
  })
  .refine((data) => Boolean(data.credential || data.accessToken), {
    message: "Credencial do Google é obrigatória",
  });

const emailOnlySchema = z.object({
  email: emailSchema,
});

const resetPasswordSchema = z.object({
  token: z
    .string({ error: "Link inválido. Peça um novo." })
    .trim()
    .min(10, "Link inválido. Peça um novo.")
    .max(256, "Link inválido. Peça um novo."),
  password: passwordPolicySchema,
});

const verifyEmailQuerySchema = z.object({
  token: z
    .string({ error: "Link inválido. Peça um novo." })
    .trim()
    .min(10, "Link inválido. Peça um novo.")
    .max(256, "Link inválido. Peça um novo."),
});

const updateMeSchema = z.object({
  name: z
    .string({ error: "Nome é obrigatório" })
    .trim()
    .min(2, "Nome muito curto")
    .max(60, "Nome muito longo"),
});

const changePasswordSchema = z.object({
  currentPassword: z.string({ error: "Senha atual é obrigatória" }).min(1, "Senha atual é obrigatória").max(128),
  newPassword: passwordPolicySchema,
});

const deleteMeSchema = z.object({
  password: z.string({ error: "Senha é obrigatória para excluir a conta" }).min(1, "Senha é obrigatória para excluir a conta").max(128),
  newOwnerId: z.string().trim().regex(/^[a-f\d]{24}$/i, "Novo administrador inválido").optional(),
});

const transactionBaseSchema = z.object({
  type: z.enum(["income", "expense"], { error: "Escolha se é entrada ou saída" }),
  value: z.coerce
    .number({ error: "Valor inválido" })
    .finite("Valor inválido")
    .positive("Valor deve ser maior que zero")
    .max(1e11, "Valor excede o limite permitido"),
  category: z
    .string({ error: "Categoria é obrigatória" })
    .trim()
    .min(1, "Categoria é obrigatória")
    .max(80, "Categoria muito longa"),
  group: z
    .enum(["fixed", "variable", "planned", "unexpected"])
    .optional()
    .default("variable"),
  date: z.union([z.string().trim().min(1), z.date()]),
  description: optionalNullableString(300),
});

const updateTransactionSchema = z
  .object({
    type: z.enum(["income", "expense"]).optional(),
    value: z.coerce.number().finite().positive("Valor deve ser maior que zero").max(1e11).optional(),
    category: z.string().trim().min(1, "Categoria inválida").max(80).optional(),
    group: z.enum(["fixed", "variable", "planned", "unexpected"]).optional(),
    date: z.union([z.string().trim().min(1), z.date()]).optional(),
    description: z
      .union([z.string().trim().max(300), z.null()])
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Informe ao menos um campo para atualizar",
  });

const bulkTransactionsSchema = z.object({
  transactions: z
    .array(transactionBaseSchema)
    .min(1, "Envie ao menos uma transação")
    .max(500, "Limite de 500 transações por importação"),
  skipDuplicates: z.boolean().optional().default(true),
});

const categoryIconSchema = z
  .string()
  .trim()
  .regex(/^fa-[a-z0-9-]+$/, "Ícone inválido")
  .max(40, "Ícone inválido")
  .optional();

const categoryColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida (use formato hexadecimal #RRGGBB)")
  .optional();

const createCategorySchema = z.object({
  name: z
    .string({ error: "Nome é obrigatório" })
    .trim()
    .min(1, "Nome é obrigatório")
    .max(60, "Nome muito longo"),
  type: z.enum(["income", "expense"], { error: "Escolha se é entrada ou saída" }),
  icon: categoryIconSchema,
  color: categoryColorSchema,
});

const updateCategorySchema = z.object({
  name: z
    .string({ error: "Nome é obrigatório" })
    .trim()
    .min(1, "Nome é obrigatório")
    .max(60, "Nome muito longo"),
  type: z.enum(["income", "expense"]).optional(),
  icon: categoryIconSchema,
  color: categoryColorSchema,
});

const moveBoxSchema = z.object({
  type: z.enum(["in", "out"], { error: "Tipo de movimentação inválido" }),
  value: z.coerce
    .number({ error: "Valor inválido" })
    .finite()
    .positive("Valor deve ser maior que zero")
    .max(1e11),
  syncWallet: z.boolean().optional().default(false),
});

const joinFamilySchema = z.object({
  code: z
    .string({ error: "Código de convite é obrigatório" })
    .trim()
    .min(4, "Código de convite inválido")
    .max(32, "Código de convite inválido")
    .transform((v) => v.toUpperCase()),
});

const updateFamilyNameSchema = z.object({
  name: z
    .string({ error: "Nome da família é obrigatório" })
    .trim()
    .min(2, "Nome da família muito curto")
    .max(80, "Nome da família muito longo"),
});

const updateMemberRoleSchema = z.object({
  role: z.enum(["admin", "member"], { error: "Papel inválido. Use admin ou member" }),
});

const transferOwnershipSchema = z.object({
  memberId: z
    .string({ error: "Membro destino é obrigatório" })
    .trim()
    .regex(/^[a-f\d]{24}$/i, "Membro inválido"),
});

const createBudgetSchema = z.object({
  category: z
    .string({ error: "Categoria é obrigatória" })
    .trim()
    .min(1, "Categoria é obrigatória")
    .max(80, "Categoria muito longa"),
  monthlyLimit: z.coerce
    .number({ error: "Limite mensal inválido" })
    .finite()
    .positive("Limite mensal deve ser maior que zero")
    .max(1e11),
  alertThreshold: z.coerce
    .number()
    .finite()
    .min(10, "Alerta deve ser entre 10% e 100%")
    .max(100, "Alerta deve ser entre 10% e 100%")
    .optional()
    .default(80),
});

const updateBudgetSchema = z
  .object({
    category: z.string().trim().min(1).max(80).optional(),
    monthlyLimit: z.coerce.number().finite().positive("Limite mensal deve ser maior que zero").max(1e11).optional(),
    alertThreshold: z.coerce.number().finite().min(10).max(100).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Informe ao menos um campo para atualizar",
  });

const cardBrandEnum = z.enum(["visa", "mastercard", "elo", "amex", "hipercard", "outro"]);
const cardColorEnum = z.enum(["graphite", "indigo", "emerald", "amber", "crimson", "violet", "purple", "orange", "orange-blue", "black", "platinum", "gold", "carbon", "red", "yellow", "blue", "green", "sky"]);

const createCardSchema = z.object({
  name: z
    .string({ error: "Nome do cartão é obrigatório" })
    .trim()
    .min(2, "Nome do cartão muito curto")
    .max(80, "Nome do cartão muito longo"),
  brand: cardBrandEnum.optional().default("mastercard"),
  last4: z
    .string()
    .trim()
    .regex(/^(\d{4})?$/, "Informe exatamente 4 dígitos ou deixe em branco")
    .optional()
    .default(""),
  color: cardColorEnum.optional().default("graphite"),
  limit: z.coerce
    .number({ error: "Limite inválido" })
    .finite()
    .positive("Limite deve ser maior que zero")
    .max(1e11),
  closingDay: z.coerce
    .number({ error: "Dia de fechamento inválido" })
    .int()
    .min(1, "Dia de fechamento deve ser entre 1 e 28")
    .max(28, "Dia de fechamento deve ser entre 1 e 28"),
  dueDay: z.coerce
    .number({ error: "Dia de vencimento inválido" })
    .int()
    .min(1, "Dia de vencimento deve ser entre 1 e 28")
    .max(28, "Dia de vencimento deve ser entre 1 e 28"),
  defaultCategory: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .optional()
    .default("Cartão de Crédito"),
});

const updateCardSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    brand: cardBrandEnum.optional(),
    last4: z
      .string()
      .trim()
      .regex(/^(\d{4})?$/, "Informe exatamente 4 dígitos ou deixe em branco")
      .optional(),
    color: cardColorEnum.optional(),
    limit: z.coerce.number().finite().positive("Limite deve ser maior que zero").max(1e11).optional(),
    closingDay: z.coerce.number().int().min(1).max(28).optional(),
    dueDay: z.coerce.number().int().min(1).max(28).optional(),
    defaultCategory: z.string().trim().min(1).max(80).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Informe ao menos um campo para atualizar",
  });

const createCardPurchaseSchema = z.object({
  description: z
    .string({ error: "Descrição é obrigatória" })
    .trim()
    .min(1, "Descrição é obrigatória")
    .max(160, "Descrição muito longa"),
  category: z.string().trim().min(1).max(80).optional().default("Cartão de Crédito"),
  totalAmount: z.coerce
    .number({ error: "Valor inválido" })
    .finite()
    .positive("Valor deve ser maior que zero")
    .max(1e11),
  installments: z.coerce
    .number()
    .int()
    .min(1, "Parcelas deve ser entre 1 e 48")
    .max(48, "Parcelas deve ser entre 1 e 48")
    .optional()
    .default(1),
  purchaseDate: z.union([z.string().trim().min(1), z.date()]),
  firstBillingYear: z.coerce.number().int().min(2000).max(2100).optional(),
  firstBillingMonth: z.coerce.number().int().min(1).max(12).optional(),
  notes: optionalNullableString(300),
});

const payCardInvoiceSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12),
  amount: z.coerce.number().finite().positive().max(1e11).optional(),
  paidAt: z.union([z.string().trim().min(1), z.date()]).optional(),
  syncWallet: z.boolean().optional().default(true),
});

const recurringFrequencyEnum = z.enum(["monthly", "biweekly", "weekly", "annual"]);

const createRecurringIncomeSchema = z.object({
  name: z
    .string({ error: "Nome da receita é obrigatório" })
    .trim()
    .min(2, "Nome muito curto")
    .max(100, "Nome muito longo"),
  amount: z.coerce
    .number({ error: "Valor inválido" })
    .finite()
    .positive("Valor deve ser maior que zero")
    .max(1e11),
  category: z.string().trim().min(1).max(80).optional().default("Salário"),
  frequency: recurringFrequencyEnum.optional().default("monthly"),
  dayOfMonth: z.coerce.number().int().min(1).max(31).optional(),
  nextReceiptDate: z.union([z.string().trim().min(1), z.date()]),
  active: z.boolean().optional().default(true),
  notes: optionalNullableString(300),
});

const updateRecurringIncomeSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    amount: z.coerce.number().finite().positive("Valor deve ser maior que zero").max(1e11).optional(),
    category: z.string().trim().min(1).max(80).optional(),
    frequency: recurringFrequencyEnum.optional(),
    dayOfMonth: z.coerce.number().int().min(1).max(31).optional(),
    nextReceiptDate: z.union([z.string().trim().min(1), z.date()]).optional(),
    active: z.boolean().optional(),
    notes: optionalNullableString(300),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Informe ao menos um campo para atualizar",
  });

const receiveRecurringIncomeSchema = z.object({
  amount: z.coerce.number().finite().positive("Valor deve ser maior que zero").max(1e11).optional(),
  date: z.union([z.string().trim().min(1), z.date()]).optional(),
  note: optionalNullableString(200),
});

const pluggyConnectTokenSchema = z.object({
  itemId: z.string().trim().min(3).max(120).optional(),
  oauthRedirectUri: z.string().trim().url("URL de redirecionamento inválida").max(400).optional(),
});

const pluggyRegisterConnectionSchema = z.object({
  itemId: z
    .string({ error: "Conexão do banco não informada" })
    .trim()
    .min(3, "itemId inválido")
    .max(120, "itemId inválido"),
  syncDays: z.coerce.number().int().min(7).max(365).optional().default(90),
  syncCreditCards: z.boolean().optional().default(true),
});

const pluggySyncConnectionSchema = z.object({
  days: z.coerce.number().int().min(7).max(365).optional().default(90),
  triggerRefresh: z.boolean().optional().default(false),
  syncCreditCards: z.boolean().optional().default(true),
});

const pluggyToggleAccountSchema = z.object({
  syncEnabled: z.boolean({ error: "syncEnabled deve ser booleano" }),
});

const updateDashboardPreferencesSchema = z.object({
  savingsGoalPercent: z.coerce.number().finite().min(0).max(100).optional(),
  monthlySpendingLimit: z.coerce.number().finite().min(0).max(1e11).optional(),
  balanceConfig: z
    .object({
      includeWalletTransactions: z.boolean().optional(),
      includeCash: z.boolean().optional(),
      includeAssets: z.boolean().optional(),
      includeBoxes: z.boolean().optional(),
      includeOpenFinance: z.boolean().optional(),
      excludedOpenFinanceAccountIds: z
        .array(z.string().trim().min(1).max(140))
        .max(200)
        .optional(),
      initialAdjustment: z.coerce.number().finite().min(-1e11).max(1e11).optional(),
    })
    .optional(),
});

const patrimonyKindEnum = z.enum(["cash", "asset", "adjustment"]);

const createPatrimonyItemSchema = z.object({
  name: z
    .string({ error: "Nome é obrigatório" })
    .trim()
    .min(1, "Nome é obrigatório")
    .max(80, "Nome muito longo"),
  kind: patrimonyKindEnum.default("cash"),
  amount: z.coerce.number({ error: "Valor inválido" }).finite("Valor inválido").min(-1e11).max(1e11),
  includeInBalance: z.boolean().optional().default(true),
  notes: optionalNullableString(200),
});

const updatePatrimonyItemSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    kind: patrimonyKindEnum.optional(),
    amount: z.coerce.number().finite().min(-1e11).max(1e11).optional(),
    includeInBalance: z.boolean().optional(),
    notes: optionalNullableString(200),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Informe ao menos um campo para atualizar",
  });

const approveTransactionSchema = z.object({
  category: z
    .string({ error: "Categoria é obrigatória" })
    .trim()
    .min(1, "Escolha uma categoria")
    .max(80, "Categoria muito longa"),
  description: z.string().trim().max(300, "Descrição muito longa").optional(),
  group: z.enum(["fixed", "variable", "planned", "unexpected"]).optional(),
  createCategoryIfMissing: z.boolean().optional().default(true),
});

module.exports = {
  registerSchema,
  loginSchema,
  googleAuthSchema,
  emailOnlySchema,
  resetPasswordSchema,
  verifyEmailQuerySchema,
  updateMeSchema,
  changePasswordSchema,
  deleteMeSchema,
  transactionBaseSchema,
  updateTransactionSchema,
  bulkTransactionsSchema,
  approveTransactionSchema,
  createCategorySchema,
  updateCategorySchema,
  moveBoxSchema,
  joinFamilySchema,
  updateFamilyNameSchema,
  updateMemberRoleSchema,
  transferOwnershipSchema,
  createBudgetSchema,
  updateBudgetSchema,
  createCardSchema,
  updateCardSchema,
  createCardPurchaseSchema,
  payCardInvoiceSchema,
  createRecurringIncomeSchema,
  updateRecurringIncomeSchema,
  receiveRecurringIncomeSchema,
  pluggyConnectTokenSchema,
  pluggyRegisterConnectionSchema,
  pluggySyncConnectionSchema,
  pluggyToggleAccountSchema,
  updateDashboardPreferencesSchema,
  createPatrimonyItemSchema,
  updatePatrimonyItemSchema,
};
