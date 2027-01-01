(function initMFDatePicker() {
  const MONTHS_PT = [
    "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
  ];
  const WEEKDAYS_PT = ["D", "S", "T", "Q", "Q", "S", "S"];

  const instances = new WeakMap();
  let activePopover = null;
  let activeOwner = null;

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function todayYmd() {
    const now = new Date();
    return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  }

  function yesterdayYmd() {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function parseYmd(value) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || "").trim());
    if (!m) return null;
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    const d = new Date(year, month - 1, day, 12, 0, 0, 0);
    if (
      d.getFullYear() !== year ||
      d.getMonth() !== month - 1 ||
      d.getDate() !== day
    ) {
      return null;
    }
    return { year, month, day, date: d };
  }

  function formatDisplay(ymd) {
    const parsed = parseYmd(ymd);
    if (!parsed) return "Selecionar data";
    return `${pad2(parsed.day)}/${pad2(parsed.month)}/${parsed.year}`;
  }

  function closeActivePopover() {
    if (activePopover) {
      activePopover.remove();
      activePopover = null;
    }
    if (activeOwner) {
      activeOwner.trigger?.setAttribute("aria-expanded", "false");
      activeOwner.wrap?.classList.remove("is-open");
      activeOwner = null;
    }
  }

  function positionPopover(popover, anchor) {
    if (!popover || !anchor) return;
    const rect = anchor.getBoundingClientRect();
    const popWidth = Math.min(296, window.innerWidth - 16);
    const popHeight = popover.offsetHeight || 312;

    let left = rect.left;
    if (left + popWidth > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - popWidth - 8);
    }

    let top = rect.bottom + 6;
    if (top + popHeight > window.innerHeight - 10 && rect.top - popHeight - 6 > 8) {
      top = rect.top - popHeight - 6;
    }

    popover.style.width = `${popWidth}px`;
    popover.style.left = `${Math.round(left)}px`;
    popover.style.top = `${Math.round(top)}px`;
  }

  function enhance(input) {
    if (!input || instances.has(input)) return instances.get(input) || null;

    const showQuick = input.dataset.quickDates === "1" || input.dataset.quickDates === "true";

    const wrap = document.createElement("div");
    wrap.className = "mf-dp-wrap";

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "mf-dp-trigger form-control";
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.setAttribute("aria-expanded", "false");

    const textSpan = document.createElement("span");
    textSpan.className = "mf-dp-trigger-text";

    const iconSpan = document.createElement("span");
    iconSpan.className = "mf-dp-trigger-icon";
    iconSpan.innerHTML = '<i class="fa-regular fa-calendar"></i>';

    trigger.append(textSpan, iconSpan);
    input.classList.add("mf-dp-native-hidden");
    input.tabIndex = -1;
    input.setAttribute("aria-hidden", "true");
    input.insertAdjacentElement("afterend", wrap);
    wrap.appendChild(trigger);

    let quickTodayBtn = null;
    let quickYesterdayBtn = null;

    if (showQuick) {
      const quickRow = document.createElement("div");
      quickRow.className = "mf-dp-quick-row";

      quickTodayBtn = document.createElement("button");
      quickTodayBtn.type = "button";
      quickTodayBtn.className = "mf-dp-quick-chip";
      quickTodayBtn.textContent = "Hoje";

      quickYesterdayBtn = document.createElement("button");
      quickYesterdayBtn.type = "button";
      quickYesterdayBtn.className = "mf-dp-quick-chip";
      quickYesterdayBtn.textContent = "Ontem";

      quickTodayBtn.addEventListener("click", () => {
        setValue(todayYmd(), true);
        closeActivePopover();
      });

      quickYesterdayBtn.addEventListener("click", () => {
        setValue(yesterdayYmd(), true);
        closeActivePopover();
      });

      quickRow.append(quickTodayBtn, quickYesterdayBtn);
      wrap.appendChild(quickRow);
    }

    let viewYear = new Date().getFullYear();
    let viewMonth = new Date().getMonth() + 1;

    function sync() {
      const val = String(input.value || "").trim();
      const parsed = parseYmd(val);
      textSpan.textContent = formatDisplay(val);
      trigger.classList.toggle("is-placeholder", !parsed);
      trigger.disabled = !!input.disabled;

      if (parsed) {
        viewYear = parsed.year;
        viewMonth = parsed.month;
      }

      if (quickTodayBtn) {
        quickTodayBtn.classList.toggle("is-active", val === todayYmd());
        quickTodayBtn.disabled = !!input.disabled;
      }
      if (quickYesterdayBtn) {
        quickYesterdayBtn.classList.toggle("is-active", val === yesterdayYmd());
        quickYesterdayBtn.disabled = !!input.disabled;
      }
    }

    function setValue(nextYmd, emit = true) {
      input.value = nextYmd;
      sync();
      if (emit) {
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }

    function renderPopover() {
      if (!activePopover) return;
      const selectedYmd = String(input.value || "").trim();
      const today = todayYmd();

      const firstDay = new Date(viewYear, viewMonth - 1, 1);
      const startWeekday = firstDay.getDay();
      const daysInMonth = new Date(viewYear, viewMonth, 0).getDate();
      const daysInPrevMonth = new Date(viewYear, viewMonth - 1, 0).getDate();

      const currentYear = new Date().getFullYear();
      const minYear = Math.min(currentYear - 10, viewYear - 2);
      const maxYear = Math.max(currentYear + 5, viewYear + 2);

      const monthOptions = MONTHS_PT.map(
        (mName, idx) => `<option value="${idx + 1}" ${idx + 1 === viewMonth ? "selected" : ""}>${mName}</option>`
      ).join("");

      const yearOptions = [];
      for (let y = minYear; y <= maxYear; y += 1) {
        yearOptions.push(`<option value="${y}" ${y === viewYear ? "selected" : ""}>${y}</option>`);
      }

      const cells = [];
      for (let i = startWeekday - 1; i >= 0; i -= 1) {
        const d = daysInPrevMonth - i;
        const mPrev = viewMonth === 1 ? 12 : viewMonth - 1;
        const yPrev = viewMonth === 1 ? viewYear - 1 : viewYear;
        const ymd = `${yPrev}-${pad2(mPrev)}-${pad2(d)}`;
        cells.push({ d, ymd, outside: true });
      }
      for (let d = 1; d <= daysInMonth; d += 1) {
        const ymd = `${viewYear}-${pad2(viewMonth)}-${pad2(d)}`;
        cells.push({ d, ymd, outside: false });
      }
      const remaining = (7 - (cells.length % 7)) % 7;
      for (let d = 1; d <= remaining; d += 1) {
        const mNext = viewMonth === 12 ? 1 : viewMonth + 1;
        const yNext = viewMonth === 12 ? viewYear + 1 : viewYear;
        const ymd = `${yNext}-${pad2(mNext)}-${pad2(d)}`;
        cells.push({ d, ymd, outside: true });
      }

      activePopover.innerHTML = `
        <div class="mf-dp-head">
          <button type="button" class="mf-dp-nav-btn js-dp-prev" aria-label="Mês anterior">
            <i class="fa-solid fa-chevron-left"></i>
          </button>
          <div class="mf-dp-ym-selects">
            <select class="form-select form-select-sm mf-dp-select js-dp-month" aria-label="Mês">${monthOptions}</select>
            <select class="form-select form-select-sm mf-dp-select js-dp-year" aria-label="Ano">${yearOptions.join("")}</select>
          </div>
          <button type="button" class="mf-dp-nav-btn js-dp-next" aria-label="Próximo mês">
            <i class="fa-solid fa-chevron-right"></i>
          </button>
        </div>

        <div class="mf-dp-weekdays" aria-hidden="true">
          ${WEEKDAYS_PT.map((w) => `<span>${w}</span>`).join("")}
        </div>

        <div class="mf-dp-grid">
          ${cells
            .map((cell) => {
              const classes = ["mf-dp-day"];
              if (cell.outside) classes.push("is-outside");
              if (cell.ymd === today) classes.push("is-today");
              if (cell.ymd === selectedYmd) classes.push("is-selected");
              return `
                <button
                  type="button"
                  class="${classes.join(" ")}"
                  data-ymd="${cell.ymd}"
                  aria-label="${formatDisplay(cell.ymd)}"
                  aria-pressed="${cell.ymd === selectedYmd ? "true" : "false"}"
                >${cell.d}</button>
              `;
            })
            .join("")}
        </div>

        <div class="mf-dp-foot">
          <button type="button" class="mf-dp-foot-btn js-dp-today">Hoje</button>
          ${input.required ? "" : '<button type="button" class="mf-dp-foot-btn is-muted js-dp-clear">Limpar</button>'}
        </div>
      `;

      activePopover.querySelector(".js-dp-prev")?.addEventListener("click", (e) => {
        e.stopPropagation();
        viewMonth -= 1;
        if (viewMonth < 1) {
          viewMonth = 12;
          viewYear -= 1;
        }
        renderPopover();
      });

      activePopover.querySelector(".js-dp-next")?.addEventListener("click", (e) => {
        e.stopPropagation();
        viewMonth += 1;
        if (viewMonth > 12) {
          viewMonth = 1;
          viewYear += 1;
        }
        renderPopover();
      });

      activePopover.querySelector(".js-dp-month")?.addEventListener("change", (e) => {
        viewMonth = Number(e.target.value) || viewMonth;
        renderPopover();
      });

      activePopover.querySelector(".js-dp-year")?.addEventListener("change", (e) => {
        viewYear = Number(e.target.value) || viewYear;
        renderPopover();
      });

      activePopover.querySelectorAll(".mf-dp-day").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const chosen = btn.dataset.ymd;
          if (chosen) {
            setValue(chosen, true);
            closeActivePopover();
            trigger.focus();
          }
        });
      });

      activePopover.querySelector(".js-dp-today")?.addEventListener("click", (e) => {
        e.stopPropagation();
        setValue(todayYmd(), true);
        closeActivePopover();
        trigger.focus();
      });

      activePopover.querySelector(".js-dp-clear")?.addEventListener("click", (e) => {
        e.stopPropagation();
        setValue("", true);
        closeActivePopover();
        trigger.focus();
      });

      positionPopover(activePopover, trigger);
    }

    function openPopover() {
      if (input.disabled) return;
      if (activeOwner && activeOwner.input === input) {
        closeActivePopover();
        return;
      }
      closeActivePopover();

      const parsed = parseYmd(input.value);
      if (parsed) {
        viewYear = parsed.year;
        viewMonth = parsed.month;
      } else {
        const now = new Date();
        viewYear = now.getFullYear();
        viewMonth = now.getMonth() + 1;
      }

      const popover = document.createElement("div");
      popover.className = "mf-dp-popover";
      popover.setAttribute("role", "dialog");
      popover.setAttribute("aria-label", "Calendário");
      document.body.appendChild(popover);

      activePopover = popover;
      activeOwner = { input, trigger, wrap };
      wrap.classList.add("is-open");
      trigger.setAttribute("aria-expanded", "true");
      renderPopover();
    }

    trigger.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      openPopover();
    });

    input.addEventListener("change", sync);
    sync();

    const api = { sync, open: openPopover, close: closeActivePopover };
    instances.set(input, api);
    return api;
  }

  function sync(inputOrSelector) {
    const el =
      typeof inputOrSelector === "string"
        ? document.querySelector(inputOrSelector)
        : inputOrSelector;
    if (!el) return;
    const inst = instances.get(el) || enhance(el);
    inst?.sync();
  }

  function syncAll() {
    document.querySelectorAll('input[type="date"][data-mf-datepicker]').forEach((el) => {
      sync(el);
    });
  }

  document.addEventListener("click", (e) => {
    if (!activePopover) return;
    if (activePopover.contains(e.target)) return;
    if (activeOwner?.wrap?.contains(e.target)) return;
    closeActivePopover();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && activePopover) {
      closeActivePopover();
    }
  });

  window.addEventListener(
    "resize",
    () => {
      if (activePopover && activeOwner?.trigger) {
        positionPopover(activePopover, activeOwner.trigger);
      }
    },
    { passive: true }
  );

  window.addEventListener(
    "scroll",
    () => {
      if (activePopover && activeOwner?.trigger) {
        positionPopover(activePopover, activeOwner.trigger);
      }
    },
    { passive: true, capture: true }
  );

  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll('input[type="date"][data-mf-datepicker]').forEach(enhance);
  });

  window.MFDatePicker = {
    enhance,
    sync,
    syncAll,
    close: closeActivePopover,
  };
})();
