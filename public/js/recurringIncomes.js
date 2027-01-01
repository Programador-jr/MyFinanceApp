(() => {
  const FREQ_LABELS = {
    monthly: "Mensal",
    biweekly: "Quinzenal",
    weekly: "Semanal",
    annual: "Anual",
  };

  const state = {
    items: [],
    summary: null,
    pendingReceiveId: null,
    pendingDeleteId: null,
  };

  const getEl = (id) => document.getElementById(id);

  function fmtBRL(value) {
    return Number(value || 0).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });
  }

  function parseMoney(raw) {
    if (typeof window.parseMoneyBR === "function") return window.parseMoneyBR(raw);
    const s = String(raw || "").trim().replace(/[^\d,.-]/g, "");
    if (!s) return 0;
    if (s.includes(",")) return Number(s.replace(/\./g, "").replace(",", ".")) || 0;
    return Number(s) || 0;
  }

  function esc(val) {
    if (typeof window.escapeHtml === "function") return window.escapeHtml(val);
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function todayIso() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }

  function formatDateBR(dateLike) {
    if (!dateLike) return "--";
    const d = new Date(dateLike);
    if (Number.isNaN(d.getTime())) return "--";
    return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
  }

  function openModal(id) {
    const el = getEl(id);
    if (!el || typeof bootstrap === "undefined") return;
    bootstrap.Modal.getOrCreateInstance(el).show();
  }

  function closeModal(id) {
    const el = getEl(id);
    if (!el || typeof bootstrap === "undefined") return;
    const inst = bootstrap.Modal.getInstance(el);
    if (inst) inst.hide();
  }

  async function loadIncomeCategoriesForModal(selected = "Salário") {
    const sel = getEl("recIncomeCategory");
    if (!sel) return;
    let names = ["Salário", "Freelance", "Aluguel", "Dividendos", "Rendimentos", "Outros"];
    try {
      const list = await apiFetch("/categories");
      const incomes = (Array.isArray(list) ? list : [])
        .filter((c) => c.type === "income")
        .map((c) => c.name);
      names = Array.from(new Set(["Salário", ...incomes, ...names]));
    } catch {
      // keep defaults
    }
    if (selected && !names.includes(selected)) names.unshift(selected);
    sel.innerHTML = names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join("");
    sel.value = selected;
  }

  async function loadRecurringIncomes() {
    const listEl = getEl("recurringIncomesList");
    const emptyEl = getEl("recurringIncomesEmpty");
    const projectedEl = getEl("recProjectedMonthly");
    const countEl = getEl("recActiveCount");

    if (!listEl) return;

    if (window.MFSkeleton) {
      window.MFSkeleton.listRows(listEl, { count: 2, showIcon: false, showRight: true });
    }

    try {
      const data = await apiFetch("/recurring-incomes");
      state.items = Array.isArray(data?.items) ? data.items : [];
      state.summary = data?.summary || {};

      if (projectedEl) {
        projectedEl.textContent = fmtBRL(state.summary.monthlyProjectedTotal || 0);
      }
      if (countEl) {
        const activeCount = Number(state.summary.activeCount || 0);
        countEl.textContent = `${activeCount} ativa${activeCount === 1 ? "" : "s"}`;
      }

      if (!state.items.length) {
        listEl.innerHTML = "";
        emptyEl?.classList.remove("d-none");
        return;
      }

      emptyEl?.classList.add("d-none");
      renderList();
    } catch (err) {
      console.error("RECURRING INCOMES LOAD ERROR:", err);
      listEl.innerHTML = "";
    }
  }

  function renderList() {
    const listEl = getEl("recurringIncomesList");
    if (!listEl) return;

    listEl.innerHTML = state.items
      .map((item) => {
        const freq = FREQ_LABELS[item.frequency] || "Mensal";
        const nextStr = formatDateBR(item.nextReceiptDate);
        const days = Number(item.daysUntilNext || 0);

        let timingText = `Próx. em ${nextStr}`;
        let timingClass = "";
        if (!item.active) {
          timingText = "Pausada";
          timingClass = "is-paused";
        } else if (days < 0) {
          timingText = `Prevista há ${Math.abs(days)}d (${nextStr})`;
          timingClass = "is-due";
        } else if (days === 0) {
          timingText = `Prevista para hoje (${nextStr})`;
          timingClass = "is-due";
        } else if (days <= 5) {
          timingText = `Em ${days} dia${days === 1 ? "" : "s"} (${nextStr})`;
          timingClass = "is-soon";
        }

        return `
          <div class="mf-rec-row ${item.active ? "" : "is-inactive"}">
            <div class="mf-rec-left">
              <div class="mf-rec-title-line">
                <span class="mf-rec-name">${esc(item.name)}</span>
                <span class="mf-rec-pill">${esc(freq)}</span>
                <span class="mf-rec-cat">${esc(item.category || "Salário")}</span>
              </div>
              <div class="mf-rec-meta ${timingClass}">
                ${esc(timingText)}${item.receivedCount > 0 ? ` · ${item.receivedCount}x recebida` : ""}
              </div>
            </div>

            <div class="mf-rec-right">
              <strong class="mf-rec-amount mf-money-blur">+ ${fmtBRL(item.amount)}</strong>
              <div class="mf-rec-actions">
                <button
                  type="button"
                  class="btn btn-sm btn-outline-success js-rec-receive"
                  data-id="${esc(item._id)}"
                  ${item.active ? "" : "disabled"}
                  title="Confirmar recebimento na carteira"
                >
                  <i class="fa-solid fa-check me-1"></i>Receber
                </button>
                <button
                  type="button"
                  class="btn btn-sm btn-outline-secondary js-rec-edit"
                  data-id="${esc(item._id)}"
                  title="Editar"
                  aria-label="Editar receita recorrente"
                >
                  <i class="fa-solid fa-pen"></i>
                </button>
                <button
                  type="button"
                  class="btn btn-sm btn-outline-danger js-rec-delete"
                  data-id="${esc(item._id)}"
                  title="Excluir"
                  aria-label="Excluir receita recorrente"
                >
                  <i class="fa-solid fa-trash"></i>
                </button>
              </div>
            </div>
          </div>
        `;
      })
      .join("");

    listEl.querySelectorAll(".js-rec-receive").forEach((btn) => {
      btn.addEventListener("click", () => openReceiveModal(btn.dataset.id));
    });
    listEl.querySelectorAll(".js-rec-edit").forEach((btn) => {
      btn.addEventListener("click", () => openEditModal(btn.dataset.id));
    });
    listEl.querySelectorAll(".js-rec-delete").forEach((btn) => {
      btn.addEventListener("click", () => handleDelete(btn.dataset.id));
    });
  }

  async function openCreateModal() {
    getEl("recIncomeId").value = "";
    getEl("recIncomeName").value = "";
    getEl("recIncomeAmount").value = "";
    getEl("recIncomeFrequency").value = "monthly";
    getEl("recIncomeNextDate").value = todayIso();
    window.MFDatePicker?.sync("recIncomeNextDate");
    getEl("recIncomeActive").checked = true;
    getEl("recIncomeNotes").value = "";
    getEl("recIncomeModalTitle").innerHTML = `<i class="fa-solid fa-repeat text-primary me-2"></i>Nova receita recorrente`;
    await loadIncomeCategoriesForModal("Salário");
    openModal("recurringIncomeModal");
  }

  async function openEditModal(id) {
    const item = state.items.find((i) => i._id === id);
    if (!item) return;

    getEl("recIncomeId").value = item._id;
    getEl("recIncomeName").value = item.name || "";
    getEl("recIncomeAmount").value = Number(item.amount || 0).toFixed(2).replace(".", ",");
    getEl("recIncomeFrequency").value = item.frequency || "monthly";
    const dt = item.nextReceiptDate ? new Date(item.nextReceiptDate) : new Date();
    getEl("recIncomeNextDate").value = !Number.isNaN(dt.getTime())
      ? dt.toISOString().slice(0, 10)
      : todayIso();
    window.MFDatePicker?.sync("recIncomeNextDate");
    getEl("recIncomeActive").checked = Boolean(item.active);
    getEl("recIncomeNotes").value = item.notes || "";
    getEl("recIncomeModalTitle").innerHTML = `<i class="fa-solid fa-pen text-primary me-2"></i>Editar receita recorrente`;
    await loadIncomeCategoriesForModal(item.category || "Salário");
    openModal("recurringIncomeModal");
  }

  async function saveRecurringIncome() {
    const id = getEl("recIncomeId").value.trim();
    const payload = {
      name: getEl("recIncomeName").value.trim(),
      amount: parseMoney(getEl("recIncomeAmount").value),
      category: getEl("recIncomeCategory").value || "Salário",
      frequency: getEl("recIncomeFrequency").value || "monthly",
      nextReceiptDate: getEl("recIncomeNextDate").value,
      active: Boolean(getEl("recIncomeActive").checked),
      notes: getEl("recIncomeNotes").value.trim(),
    };

    if (!payload.name || payload.name.length < 2) {
      showAlert("Informe o nome da receita recorrente", "warning", "triangle-exclamation");
      return;
    }
    if (!payload.amount || payload.amount <= 0) {
      showAlert("Informe um valor válido", "warning", "triangle-exclamation");
      return;
    }
    if (!payload.nextReceiptDate) {
      showAlert("Informe a data do próximo recebimento", "warning", "triangle-exclamation");
      return;
    }

    const btn = getEl("saveRecIncomeBtn");
    setLoading(btn, true);
    try {
      if (id) {
        await apiFetch(`/recurring-incomes/${encodeURIComponent(id)}`, "PUT", payload);
        showAlert("Receita recorrente atualizada", "success", "check-circle");
      } else {
        await apiFetch("/recurring-incomes", "POST", payload);
        showAlert("Receita recorrente cadastrada", "success", "check-circle");
      }
      closeModal("recurringIncomeModal");
      await loadRecurringIncomes();
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(btn, false);
    }
  }

  function openReceiveModal(id) {
    const item = state.items.find((i) => i._id === id);
    if (!item) return;

    state.pendingReceiveId = id;
    getEl("receiveRecMeta").textContent = `${item.name} · ${item.category || "Salário"} (${FREQ_LABELS[item.frequency] || "Mensal"})`;
    getEl("receiveRecAmount").value = Number(item.amount || 0).toFixed(2).replace(".", ",");
    getEl("receiveRecDate").value = todayIso();
    window.MFDatePicker?.sync("receiveRecDate");
    getEl("receiveRecNote").value = "";
    openModal("receiveRecurringModal");
  }

  async function confirmReceive() {
    const id = state.pendingReceiveId;
    if (!id) return;

    const amount = parseMoney(getEl("receiveRecAmount").value);
    const date = getEl("receiveRecDate").value || todayIso();
    const note = getEl("receiveRecNote").value.trim();

    if (!amount || amount <= 0) {
      showAlert("Informe um valor válido", "warning", "triangle-exclamation");
      return;
    }

    const btn = getEl("confirmReceiveRecBtn");
    setLoading(btn, true);
    try {
      await apiFetch(`/recurring-incomes/${encodeURIComponent(id)}/receive`, "POST", {
        amount,
        date,
        note,
      });
      showAlert("Receita lançada na carteira e próximo ciclo agendado", "success", "check-circle");
      closeModal("receiveRecurringModal");
      await loadRecurringIncomes();
      window.dispatchEvent(new CustomEvent("mf:transactionsUpdated"));
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(btn, false);
    }
  }

  async function handleDelete(id) {
    if (!id) return;
    try {
      await apiFetch(`/recurring-incomes/${encodeURIComponent(id)}`, "DELETE");
      showAlert("Receita recorrente removida", "success", "check-circle");
      await loadRecurringIncomes();
    } catch (err) {
      console.error(err);
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    getEl("openNewRecIncomeBtn")?.addEventListener("click", openCreateModal);
    getEl("saveRecIncomeBtn")?.addEventListener("click", saveRecurringIncome);
    getEl("confirmReceiveRecBtn")?.addEventListener("click", confirmReceive);

    loadRecurringIncomes();
  });
})();
