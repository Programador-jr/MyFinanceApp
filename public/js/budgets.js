document.addEventListener("DOMContentLoaded", () => {
  if (typeof checkAuth === "function") checkAuth();

  const monthPicker = document.getElementById("budgetMonthPicker");
  const openCreateBtn = document.getElementById("openCreateBudgetBtn");
  const emptyCreateBtn = document.getElementById("emptyCreateBudgetBtn");
  const grid = document.getElementById("budgetsGrid");
  const emptyState = document.getElementById("budgetsEmptyState");

  const totalLimitEl = document.getElementById("budgetTotalLimit");
  const totalSpentEl = document.getElementById("budgetTotalSpent");
  const totalRemainingEl = document.getElementById("budgetTotalRemaining");

  const editorModalEl = document.getElementById("budgetEditorModal");
  const editorModal = editorModalEl ? new bootstrap.Modal(editorModalEl) : null;
  const editorTitle = document.getElementById("budgetEditorTitle");
  const budgetIdInput = document.getElementById("budgetIdInput");
  const categorySelect = document.getElementById("budgetCategorySelect");
  const limitInput = document.getElementById("budgetLimitInput");
  const thresholdInput = document.getElementById("budgetThresholdInput");
  const saveBudgetBtn = document.getElementById("saveBudgetBtn");

  const deleteModalEl = document.getElementById("deleteBudgetModal");
  const deleteModal = deleteModalEl ? new bootstrap.Modal(deleteModalEl) : null;
  const confirmDeleteBtn = document.getElementById("confirmDeleteBudgetBtn");

  let budgets = [];
  let expenseCategories = [];
  let categoriesMap = new Map();
  let deletingBudgetId = null;

  const now = new Date();
  const initialMonthVal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  if (monthPicker) monthPicker.value = initialMonthVal;

  function getSelectedYearMonth() {
    const raw = String(monthPicker?.value || initialMonthVal);
    const [y, m] = raw.split("-").map(Number);
    return {
      year: Number.isFinite(y) ? y : now.getFullYear(),
      month: Number.isFinite(m) ? m : now.getMonth() + 1,
    };
  }

  function populateCategorySelect(selectedValue = "") {
    if (!categorySelect) return;
    const names = [...expenseCategories];
    if (selectedValue && !names.includes(selectedValue)) {
      names.push(selectedValue);
    }
    names.sort((a, b) => a.localeCompare(b, "pt-BR"));

    if (!names.length) {
      categorySelect.innerHTML = '<option value="">Cadastre categorias de saída primeiro</option>';
      return;
    }

    categorySelect.innerHTML = names
      .map((name) => {
        const safe = escapeHtml(name);
        return `<option value="${safe}">${safe}</option>`;
      })
      .join("");

    if (selectedValue) {
      categorySelect.value = selectedValue;
    }
  }

  async function loadCategories() {
    try {
      const data = await apiFetch("/categories");
      const list = Array.isArray(data) ? data : data?.categories || [];
      categoriesMap = window.MFCategoryIcons ? window.MFCategoryIcons.buildCategoryMap(list) : new Map();
      expenseCategories = list
        .filter((c) => c.type === "expense")
        .map((c) => String(c.name || "").trim())
        .filter(Boolean);
      populateCategorySelect();
    } catch {
      expenseCategories = [];
    }
  }

  function renderSummary(summary) {
    if (totalLimitEl) totalLimitEl.textContent = formatCurrency(summary?.totalLimit || 0);
    if (totalSpentEl) totalSpentEl.textContent = formatCurrency(summary?.totalSpent || 0);
    if (totalRemainingEl) totalRemainingEl.textContent = formatCurrency(summary?.totalRemaining || 0);
  }

  function renderBudgets() {
    if (!grid || !emptyState) return;

    if (!budgets.length) {
      grid.innerHTML = "";
      emptyState.classList.remove("d-none");
      return;
    }

    emptyState.classList.add("d-none");

    grid.innerHTML = budgets
      .map((item) => {
        const safeId = escapeHtml(item._id || item.id || "");
        const safeCategory = escapeHtml(item.category || "");
        const pct = Math.max(0, Number(item.percentUsed || 0));
        const barWidth = Math.min(pct, 100);
        const status = item.status || "ok";

        const badgeMap = {
          exceeded: { text: "Excedido", cls: "text-bg-danger", bar: "bg-danger" },
          warning: { text: "Atenção", cls: "text-bg-warning", bar: "bg-warning" },
          ok: { text: "Dentro do limite", cls: "text-bg-success", bar: "bg-success" },
        };
        const meta = badgeMap[status] || badgeMap.ok;

        const footerNote =
          status === "exceeded"
            ? `<span class="text-danger fw-semibold">Ultrapassou em <span class="mf-money-blur">${formatCurrency(item.exceededBy || 0)}</span></span>`
            : `<span class="text-muted">Restam <span class="mf-money-blur">${formatCurrency(item.remaining || 0)}</span></span>`;

        const categoryBadgeHtml = window.MFCategoryIcons
          ? window.MFCategoryIcons.renderBadgeHtml(item.category || "", categoriesMap)
          : `<span class="fw-bold">${safeCategory}</span>`;

        return `
          <div class="col">
            <div class="card p-3 shadow-sm h-100 budget-card is-${status}">
              <div class="d-flex justify-content-between align-items-start gap-2 mb-2">
                <div>
                  <h2 class="h6 mb-1 fw-bold">${categoryBadgeHtml}</h2>
                  <span class="badge ${meta.cls}">${meta.text}</span>
                </div>
                <div class="d-flex gap-1">
                  <button class="btn btn-sm btn-outline-primary" type="button" data-action="edit" data-id="${safeId}" title="Editar">
                    <i class="fa-solid fa-pen"></i>
                  </button>
                  <button class="btn btn-sm btn-outline-danger" type="button" data-action="delete" data-id="${safeId}" title="Excluir">
                    <i class="fa-solid fa-trash"></i>
                  </button>
                </div>
              </div>

              <div class="d-flex justify-content-between small mt-2 mb-1">
                <span>Gasto: <strong class="mf-money-blur">${formatCurrency(item.spent || 0)}</strong></span>
                <span>Limite: <strong class="mf-money-blur">${formatCurrency(item.monthlyLimit || 0)}</strong></span>
              </div>

              <div class="progress mb-2" style="height: 10px;" role="progressbar" aria-valuenow="${Math.round(barWidth)}" aria-valuemin="0" aria-valuemax="100">
                <div class="progress-bar ${meta.bar}" style="width: ${barWidth}%"></div>
              </div>

              <div class="d-flex justify-content-between align-items-center small mt-auto">
                ${footerNote}
                <span class="text-muted">${pct.toFixed(1)}% (alerta em ${item.alertThreshold || 80}%)</span>
              </div>
            </div>
          </div>
        `;
      })
      .join("");
  }

  async function loadBudgets() {
    const { year, month } = getSelectedYearMonth();
    const tzOffset = new Date().getTimezoneOffset();
    const skel = window.MFSkeleton;

    if (skel) {
      skel.setTextLoading([totalLimitEl, totalSpentEl, totalRemainingEl], true);
      emptyState?.classList.add("d-none");
      if (grid) skel.cards(grid, { count: 3, colClass: "col", lines: 2 });
    }

    try {
      const data = await apiFetch(
        `/budgets/status?year=${encodeURIComponent(year)}&month=${encodeURIComponent(month)}&tzOffset=${encodeURIComponent(tzOffset)}`
      );
      budgets = Array.isArray(data?.items) ? data.items : [];
      renderSummary(data?.summary || {});
      renderBudgets();
    } catch {
      budgets = [];
      renderSummary({});
      renderBudgets();
    } finally {
      if (skel) {
        skel.setTextLoading([totalLimitEl, totalSpentEl, totalRemainingEl], false);
        skel.clearBusy(grid);
      }
    }
  }

  function openCreateModal() {
    if (budgetIdInput) budgetIdInput.value = "";
    if (editorTitle) {
      editorTitle.innerHTML = '<i class="fa-solid fa-bullseye text-primary me-2"></i>Novo orçamento';
    }
    populateCategorySelect();
    if (limitInput) setMoneyInputValue(limitInput, "", { allowEmpty: true });
    if (thresholdInput) thresholdInput.value = "80";
    editorModal?.show();
  }

  function openEditModal(id) {
    const item = budgets.find((b) => String(b._id || b.id) === String(id));
    if (!item) return;

    if (budgetIdInput) budgetIdInput.value = String(item._id || item.id);
    if (editorTitle) {
      editorTitle.innerHTML = '<i class="fa-solid fa-pen text-primary me-2"></i>Editar orçamento';
    }
    populateCategorySelect(item.category);
    if (limitInput) setMoneyInputValue(limitInput, item.monthlyLimit, { allowEmpty: false });
    if (thresholdInput) thresholdInput.value = String(item.alertThreshold || 80);
    editorModal?.show();
  }

  async function saveBudget() {
    const id = String(budgetIdInput?.value || "").trim();
    const category = String(categorySelect?.value || "").trim();
    const monthlyLimit = getMoneyInputValue(limitInput, 0);
    const alertThreshold = Number(thresholdInput?.value || 80);

    if (!category) {
      showAlert("Selecione uma categoria", "warning", "triangle-exclamation");
      return;
    }

    if (!monthlyLimit || monthlyLimit <= 0) {
      showAlert("Informe um limite mensal maior que zero", "warning", "triangle-exclamation");
      return;
    }

    setLoading(saveBudgetBtn, true);
    try {
      const payload = { category, monthlyLimit, alertThreshold };
      if (id) {
        await apiFetch(`/budgets/${encodeURIComponent(id)}`, "PUT", payload);
        showAlert("Orçamento atualizado!", "success", "check-circle");
      } else {
        await apiFetch("/budgets", "POST", payload);
        showAlert("Orçamento salvo!", "success", "check-circle");
      }
      editorModal?.hide();
      await loadBudgets();
    } catch {
      // apiFetch displays alert
    } finally {
      setLoading(saveBudgetBtn, false);
    }
  }

  async function confirmDelete() {
    if (!deletingBudgetId) return;
    setLoading(confirmDeleteBtn, true);
    try {
      await apiFetch(`/budgets/${encodeURIComponent(deletingBudgetId)}`, "DELETE");
      deleteModal?.hide();
      deletingBudgetId = null;
      showAlert("Orçamento excluído!", "success", "check-circle");
      await loadBudgets();
    } catch {
      // apiFetch displays alert
    } finally {
      setLoading(confirmDeleteBtn, false);
    }
  }

  grid?.addEventListener("click", (event) => {
    const btn = event.target.closest("button[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;
    if (!id) return;

    if (action === "edit") openEditModal(id);
    if (action === "delete") {
      deletingBudgetId = id;
      deleteModal?.show();
    }
  });

  openCreateBtn?.addEventListener("click", openCreateModal);
  emptyCreateBtn?.addEventListener("click", openCreateModal);
  saveBudgetBtn?.addEventListener("click", saveBudget);
  confirmDeleteBtn?.addEventListener("click", confirmDelete);
  monthPicker?.addEventListener("change", loadBudgets);

  Promise.all([loadCategories(), loadBudgets()]);
});
