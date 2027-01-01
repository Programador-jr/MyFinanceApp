const Category = require("../models/Category");

// Comparação sem diferenciar maiúsculas nem acentos ("alimentacao" == "Alimentação").
const NAME_COLLATION = { locale: "pt", strength: 1 };

function cleanCategoryName(name) {
  return String(name || "").trim().replace(/\s+/g, " ");
}

/**
 * Procura uma categoria da família (ou fixa) com o mesmo nome.
 * Prefere a do mesmo tipo; se só existir com outro tipo, devolve essa também,
 * para não criar duas categorias com o mesmo nome.
 */
async function findExistingCategory(familyId, name, type = null) {
  const clean = cleanCategoryName(name);
  if (!clean) return null;

  const scope = familyId ? [{ isFixed: true }, { familyId }] : [{ isFixed: true }];
  const matches = await Category.find({ name: clean, $or: scope })
    .collation(NAME_COLLATION)
    .sort({ isFixed: -1, createdAt: 1 })
    .limit(5)
    .lean();

  if (!matches.length) return null;
  if (type) {
    const sameType = matches.find((item) => item.type === type);
    if (sameType) return sameType;
  }
  return matches[0];
}

/**
 * Devolve o nome canônico da categoria: usa a existente quando houver
 * e só cria uma nova quando nenhuma com esse nome existir.
 */
async function resolveCategoryName(familyId, name, type, { create = true, fallback = "" } = {}) {
  const clean = cleanCategoryName(name) || cleanCategoryName(fallback);
  if (!clean) return "";

  const existing = await findExistingCategory(familyId, clean, type);
  if (existing) return existing.name;
  if (!create || !familyId || !["income", "expense"].includes(type)) return clean;

  try {
    const created = await Category.create({ familyId, name: clean, type, isFixed: false });
    return created.name;
  } catch {
    // Outra requisição pode ter criado a mesma categoria ao mesmo tempo.
    const raced = await findExistingCategory(familyId, clean, type);
    return raced ? raced.name : clean;
  }
}

module.exports = {
  NAME_COLLATION,
  cleanCategoryName,
  findExistingCategory,
  resolveCategoryName,
};
