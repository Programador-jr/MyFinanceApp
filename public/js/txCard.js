// Shared transaction card + detail sheet, used by Lançamentos and Histórico so both look the same.
(function () {
  function esc(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  const AVATAR_COLORS = ["#3b82f6", "#8b5cf6", "#f59e0b", "#ef4444", "#10b981", "#ec4899", "#06b6d4", "#f97316"];

  function avatarColorFor(key) {
    let hash = 0;
    for (const ch of String(key || "")) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    return AVATAR_COLORS[hash % AVATAR_COLORS.length];
  }

  function initials(name) {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "?";
    return ((parts[0][0] || "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
  }

  function avatarHtml({ key = "", name = "", url = "", size = "" } = {}) {
    const color = avatarColorFor(key || name);
    const img = url ? `<img src="${esc(url)}" alt="" loading="lazy" data-mf-fallback="remove" />` : "";
    return `<span class="tx-card-avatar ${size}" style="--tx-avatar-color:${color}" aria-hidden="true">${img}<span>${esc(initials(name))}</span></span>`;
  }

  function moneyBRL(v) {
    return Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }

  function categoryIconHtml(category, categoryMap) {
    return window.MFCategoryIcons
      ? window.MFCategoryIcons.renderBadgeHtml(category || "Sem categoria", categoryMap, { showName: false })
      : '<span class="mf-cat-icon-box"><i class="fa-solid fa-tag"></i></span>';
  }

  function bankBadgeHtml(t) {
    return t?.institutionName && window.MFBankIcons?.renderMiniBadgeHtml
      ? window.MFBankIcons.renderMiniBadgeHtml({
          name: t.institutionName,
          color: t.institutionColor,
          imageUrl: t.institutionImageUrl,
        })
      : "";
  }

  /**
   * vm: { id, type, value, title, subParts: [html], dateLabel, memberName, memberKey, memberAvatarUrl,
   *       categoryIcon (html), canMutate, extraClass, wrapClass }
   */
  function cardHtml(vm) {
    const typeClass = vm.type === "income" ? "is-income" : "is-expense";
    const signed = `${vm.type === "income" ? "+" : "−"} ${moneyBRL(vm.value)}`;
    const id = esc(vm.id || "");
    const sub = (vm.subParts || []).filter(Boolean).join('<span class="tx-card-dot" aria-hidden="true">·</span>');
    const actions =
      vm.canMutate && vm.id
        ? `<div class="transaction-latest-actions">
            <button class="btn btn-sm btn-outline-primary me-1 transactions-action-btn" type="button" data-action="edit" data-id="${id}" aria-label="Editar" title="Editar"><i class="fa-solid fa-pen"></i></button>
            <button class="btn btn-sm btn-outline-danger transactions-action-btn" type="button" data-action="delete" data-id="${id}" aria-label="Excluir" title="Excluir"><i class="fa-solid fa-trash"></i></button>
          </div>`
        : "";
    return `
      <div class="${vm.wrapClass || "col-12 col-md-6 col-xl-4"}">
        <article class="transaction-latest-card tx-card ${typeClass} ${vm.extraClass || ""}" data-tx-id="${id}" tabindex="0" role="button" aria-label="Ver detalhes de ${esc(vm.titleText || "lançamento")}">
          <div class="tx-card-main">
            <div class="tx-card-icon">${vm.categoryIcon || ""}</div>
            <div class="tx-card-copy">
              <div class="tx-card-title" title="${esc(vm.titleText || "")}">${vm.title}</div>
              <div class="tx-card-sub">${sub}</div>
            </div>
            <div class="tx-card-amount ${typeClass}">
              <span class="visually-hidden">${vm.type === "income" ? "Entrada" : "Saída"}:</span>
              <strong class="transaction-latest-value">${esc(signed)}</strong>
              <span class="tx-card-date">${esc(vm.dateLabel || "")}</span>
            </div>
          </div>
          <div class="tx-card-footer">
            <div class="tx-card-member" title="Responsável: ${esc(vm.memberName)}">
              ${avatarHtml({ key: vm.memberKey, name: vm.memberName, url: vm.memberAvatarUrl })}
              <span class="tx-card-member-name">${esc(vm.memberName)}</span>
            </div>
            ${actions}
          </div>
        </article>
      </div>`;
  }

  /* ---------------- Detail sheet ---------------- */
  let sheetEl = null;
  let sheetActions = {};

  function ensureSheet() {
    if (sheetEl) return sheetEl;
    sheetEl = document.createElement("div");
    sheetEl.className = "modal fade mf-sheet mf-tx-sheet";
    sheetEl.id = "mfTxDetailSheet";
    sheetEl.tabIndex = -1;
    sheetEl.setAttribute("aria-labelledby", "mfTxDetailTitle");
    sheetEl.setAttribute("aria-hidden", "true");
    sheetEl.innerHTML = `
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content">
          <div class="mf-tx-sheet-grip" aria-hidden="true"></div>
          <div class="mf-tx-sheet-body" id="mfTxDetailBody"></div>
        </div>
      </div>`;
    document.body.appendChild(sheetEl);
    sheetEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-sheet-action]");
      if (!btn) return;
      const fn = sheetActions[btn.dataset.sheetAction];
      bootstrap.Modal.getOrCreateInstance(sheetEl).hide();
      if (typeof fn === "function") setTimeout(fn, 180);
    });
    return sheetEl;
  }

  function row(label, valueHtml) {
    if (valueHtml === null || valueHtml === undefined || valueHtml === "") return "";
    return `<div class="mf-tx-detail-row"><dt>${esc(label)}</dt><dd>${valueHtml}</dd></div>`;
  }

  function formatFullDate(raw) {
    const d = raw ? new Date(raw) : null;
    if (!d || Number.isNaN(d.getTime())) return "";
    // Dates are stored at UTC midnight: show the calendar day, not the local shift
    return d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric", timeZone: "UTC" });
  }

  function formatDateTime(raw) {
    const d = raw ? new Date(raw) : null;
    if (!d || Number.isNaN(d.getTime())) return "";
    return d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
  }

  /**
   * t: the raw transaction from the API. ctx: { memberName, memberKey, memberAvatarUrl, groupLabel,
   *   categoryMap, canMutate, onEdit, onDelete, extraRows: [[label, html]] }
   */
  function openDetail(t, ctx = {}) {
    if (!t || typeof bootstrap === "undefined") return;
    const el = ensureSheet();
    const isIncome = t.type === "income";
    const typeClass = isIncome ? "is-income" : "is-expense";
    const category = t.category || "Sem categoria";
    const title = t.description || category;
    const imported = /^pluggy:/.test(String(t.externalId || ""));
    const pending = t.approvalStatus === "pending";

    const origin = imported
      ? `<span class="mf-tx-detail-chip"><i class="fa-solid fa-building-columns"></i> Importado do banco (Open Finance)</span>`
      : t.cardId
        ? `<span class="mf-tx-detail-chip"><i class="fa-solid fa-credit-card"></i> Pagamento de fatura de cartão</span>`
        : `<span class="mf-tx-detail-chip"><i class="fa-solid fa-pen-to-square"></i> Registrado no app</span>`;

    const bank = t.institutionName
      ? `${bankBadgeHtml(t)}${t.accountName ? ` <span class="mf-tx-detail-muted">${esc(t.accountName)}</span>` : ""}`
      : "";

    const rows = [
      row("Data", esc(formatFullDate(t.date))),
      row("Categoria", window.MFCategoryIcons
        ? window.MFCategoryIcons.renderBadgeHtml(category, ctx.categoryMap, { size: "sm" })
        : esc(category)),
      row("Tipo de gasto", ctx.groupLabel ? esc(ctx.groupLabel) : ""),
      row("Responsável", `<span class="mf-tx-detail-member">${avatarHtml({ key: ctx.memberKey, name: ctx.memberName, url: ctx.memberAvatarUrl, size: "is-sm" })}${esc(ctx.memberName || "")}</span>`),
      row("Conta", bank),
      row("Origem", origin),
      row("Situação", pending
        ? `<span class="mf-tx-detail-chip is-warning"><i class="fa-solid fa-clock"></i> Aguardando categoria${t.suggestedCategory ? ` (sugestão: ${esc(t.suggestedCategory)})` : ""}</span>`
        : ""),
      ...(ctx.extraRows || []).map(([label, html]) => row(label, html)),
      row("Registrado em", esc(formatDateTime(t.createdAt))),
    ].join("");

    sheetActions = { edit: ctx.onEdit, delete: ctx.onDelete };
    const actions = ctx.canMutate
      ? `<div class="mf-tx-sheet-actions">
          <button type="button" class="btn btn-outline-danger" data-sheet-action="delete"><i class="fa-solid fa-trash me-1"></i>Excluir</button>
          <button type="button" class="btn btn-primary" data-sheet-action="edit"><i class="fa-solid fa-pen me-1"></i>Editar</button>
        </div>`
      : "";

    el.querySelector("#mfTxDetailBody").innerHTML = `
      <div class="mf-tx-sheet-head">
        <div class="tx-card-icon">${categoryIconHtml(category, ctx.categoryMap)}</div>
        <div class="mf-tx-sheet-title-wrap">
          <h2 class="mf-tx-sheet-title" id="mfTxDetailTitle">${esc(title)}</h2>
          <span class="mf-tx-sheet-kind ${typeClass}">${isIncome ? "Entrada" : "Saída"}</span>
        </div>
        <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Fechar"></button>
      </div>
      <div class="mf-tx-sheet-amount ${typeClass} mf-money-blur">${isIncome ? "+" : "−"} ${esc(moneyBRL(t.value))}</div>
      <dl class="mf-tx-detail-list">${rows}</dl>
      ${actions}`;

    bootstrap.Modal.getOrCreateInstance(el).show();
  }

  /** Opens the detail when a card is tapped (not its edit/delete buttons). */
  function bindDetail(container, resolve) {
    if (!container || container.dataset.txDetailBound) return;
    container.dataset.txDetailBound = "1";
    const handler = (e) => {
      if (e.target.closest("button, a, input, select, label")) return;
      const card = e.target.closest(".tx-card[data-tx-id]");
      if (!card || !container.contains(card)) return;
      if (e.type === "keydown") {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
      }
      resolve(card.dataset.txId);
    };
    container.addEventListener("click", handler);
    container.addEventListener("keydown", handler);
  }

  window.MFTxCard = { cardHtml, openDetail, bindDetail, avatarHtml, bankBadgeHtml, categoryIconHtml, moneyBRL };
})();
