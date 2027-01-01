(function () {
  function escHtml(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizeKey(name) {
    return String(name || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim();
  }

  function safeHex(color, fallback) {
    const raw = String(color || "").trim();
    if (!raw) return fallback;
    const withHash = raw.startsWith("#") ? raw : `#${raw}`;
    return /^#[0-9a-fA-F]{6}$/.test(withHash) ? withHash : fallback;
  }

  const BANK_CATALOG = [
    {
      match: ["banco do brasil", "ourocard", "bb "],
      exact: ["bb"],
      bg: "#F8D117",
      fg: "#0038A8",
      label: "Banco do Brasil",
      logoId: 211,
      svg: `<svg viewBox="0 0 36 36" width="100%" height="100%" aria-hidden="true">
        <rect width="36" height="36" rx="9" fill="#F8D117"/>
        <path d="M18 7.5L27 13.5L23.5 15.8L18 12.1L12.5 15.8L9 13.5L18 7.5Z" fill="#0038A8"/>
        <path d="M18 28.5L9 22.5L12.5 20.2L18 23.9L23.5 20.2L27 22.5L18 28.5Z" fill="#0038A8"/>
        <path d="M10 18L18 12.8L26 18L18 23.2L10 18ZM14.2 18L18 20.5L21.8 18L18 15.5L14.2 18Z" fill="#0038A8"/>
      </svg>`,
    },
    {
      match: ["picpay", "pic pay"],
      bg: "#21C25E",
      fg: "#FFFFFF",
      label: "PicPay",
      logoId: 651,
      svg: `<svg viewBox="0 0 36 36" width="100%" height="100%" aria-hidden="true">
        <rect width="36" height="36" rx="9" fill="#21C25E"/>
        <path d="M11 25.5V12.5H17.2C20.2 12.5 22 14.1 22 16.8C22 19.5 20.2 21.1 17.2 21.1H14.2V25.5H11ZM14.2 18.4H16.8C18.2 18.4 18.9 17.8 18.9 16.8C18.9 15.8 18.2 15.2 16.8 15.2H14.2V18.4Z" fill="#FFFFFF"/>
        <rect x="23" y="10.5" width="4.8" height="4.8" rx="1.2" fill="none" stroke="#FFFFFF" stroke-width="1.8"/>
      </svg>`,
    },
    {
      match: ["nubank", "nu financeira", "nu pagamentos", "conta nu", "ultravioleta"],
      bg: "#820AD1",
      fg: "#FFFFFF",
      label: "Nubank",
      logoId: 212,
      svg: `<svg viewBox="0 0 36 36" width="100%" height="100%" aria-hidden="true">
        <rect width="36" height="36" rx="9" fill="#820AD1"/>
        <path d="M9.5 24V15.4C9.5 13 11.1 11.6 13.4 11.6C15.7 11.6 17.2 13 17.2 15.4V24H14.7V15.7C14.7 14.5 14.1 13.8 13.3 13.8C12.5 13.8 12 14.5 12 15.7V24H9.5ZM18.8 12H21.3V20.3C21.3 21.5 21.9 22.2 22.7 22.2C23.5 22.2 24 21.5 24 20.3V12H26.5V20.6C26.5 23 24.9 24.4 22.6 24.4C20.3 24.4 18.8 23 18.8 20.6V12Z" fill="#FFFFFF"/>
      </svg>`,
    },
    {
      match: ["inter"],
      bg: "#FF7A00",
      fg: "#FFFFFF",
      label: "Inter",
      logoId: 215,
      svg: `<svg viewBox="0 0 36 36" width="100%" height="100%" aria-hidden="true">
        <rect width="36" height="36" rx="9" fill="#FF7A00"/>
        <circle cx="13.5" cy="11.5" r="2" fill="#FFFFFF"/>
        <rect x="11.9" y="15.2" width="3.2" height="10.3" rx="1.2" fill="#FFFFFF"/>
        <path d="M18 25.5V15.5H21V17C21.7 15.9 22.8 15.2 24.3 15.2C26.4 15.2 27.6 16.6 27.6 19V25.5H24.5V19.6C24.5 18.4 23.9 17.8 22.9 17.8C21.8 17.8 21.1 18.5 21.1 19.8V25.5H18Z" fill="#FFFFFF"/>
      </svg>`,
    },
    {
      match: ["itau", "itaú", "uniclass", "personnalite"],
      bg: "#EC7000",
      fg: "#003399",
      label: "Itaú",
      logoId: 201,
      svg: `<svg viewBox="0 0 36 36" width="100%" height="100%" aria-hidden="true">
        <rect width="36" height="36" rx="9" fill="#003399"/>
        <rect x="3" y="3" width="30" height="30" rx="7" fill="none" stroke="#EC7000" stroke-width="2.2"/>
        <text x="18" y="22.5" text-anchor="middle" fill="#FFCE00" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="11.5">Itaú</text>
      </svg>`,
    },
    {
      match: ["bradesco", "next"],
      bg: "#CC092F",
      fg: "#FFFFFF",
      label: "Bradesco",
      logoId: 203,
      svg: `<svg viewBox="0 0 36 36" width="100%" height="100%" aria-hidden="true">
        <rect width="36" height="36" rx="9" fill="#CC092F"/>
        <path d="M10.5 23.5C10.5 16.5 15.2 11.5 22.8 11.5C24.2 11.5 25.4 11.8 26.2 12.2C23.5 12.8 19.6 15.8 19.6 23.5H16.6C16.6 18.4 18.4 15.2 21 13.7C16.3 14.5 13.6 18 13.6 23.5H10.5Z" fill="#FFFFFF"/>
        <rect x="15.4" y="24.5" width="7.2" height="2.4" rx="1.2" fill="#FFFFFF"/>
      </svg>`,
    },
    {
      match: ["santander"],
      bg: "#EC0000",
      fg: "#FFFFFF",
      label: "Santander",
      logoId: 208,
      svg: `<svg viewBox="0 0 36 36" width="100%" height="100%" aria-hidden="true">
        <rect width="36" height="36" rx="9" fill="#EC0000"/>
        <path d="M18 9.2C18 12.4 20.6 13.8 20.6 16.4C20.6 17.9 19.7 19.1 18.7 19.8C19.5 17.8 17.5 16.2 17.5 13.6C15.4 15.2 15.4 17.5 16.4 19.3C14.1 18.5 13.1 16.3 13.6 14.2C11.4 16 10.6 18.6 11.4 21.1C12.3 23.8 15 25.4 18.1 25.4C22.4 25.4 25.4 22.5 25.4 18.8C25.4 14.5 21.1 12.2 18 9.2Z" fill="#FFFFFF"/>
      </svg>`,
    },
    {
      match: ["caixa", "cef"],
      bg: "#005CA9",
      fg: "#F39200",
      label: "Caixa",
      logoId: 219,
      svg: `<svg viewBox="0 0 36 36" width="100%" height="100%" aria-hidden="true">
        <rect width="36" height="36" rx="9" fill="#005CA9"/>
        <path d="M10.5 11.5H15.2L19.5 18L15.2 24.5H10.5L14.8 18L10.5 11.5Z" fill="#FFFFFF"/>
        <path d="M25.5 11.5H20.8L16.5 18L20.8 24.5H25.5L21.2 18L25.5 11.5Z" fill="#F39200"/>
      </svg>`,
    },
    {
      match: ["c6 bank", "c6"],
      bg: "#18181B",
      fg: "#FFFFFF",
      label: "C6 Bank",
      logoId: 226,
      svg: `<svg viewBox="0 0 36 36" width="100%" height="100%" aria-hidden="true">
        <rect width="36" height="36" rx="9" fill="#18181B"/>
        <rect x="1.5" y="1.5" width="33" height="33" rx="8" fill="none" stroke="rgba(255,255,255,0.2)" stroke-width="1.2"/>
        <text x="18" y="22.5" text-anchor="middle" fill="#FFFFFF" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="13">C6</text>
      </svg>`,
    },
    {
      match: ["mercado pago", "mercadopago"],
      bg: "#009EE3",
      fg: "#FFFFFF",
      label: "Mercado Pago",
      logoId: 206,
      svg: `<svg viewBox="0 0 36 36" width="100%" height="100%" aria-hidden="true">
        <rect width="36" height="36" rx="9" fill="#009EE3"/>
        <ellipse cx="18" cy="18" rx="11.5" ry="7.8" fill="none" stroke="#FFFFFF" stroke-width="2"/>
        <path d="M11.8 18.2C14.2 16.4 16.5 16.8 18 18.2C19.6 16.8 21.8 16.4 24.2 18.2" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round"/>
      </svg>`,
    },
    {
      match: ["btg", "pactual"],
      bg: "#0B1F44",
      fg: "#FFFFFF",
      label: "BTG Pactual",
      logoId: 214,
      svg: `<svg viewBox="0 0 36 36" width="100%" height="100%" aria-hidden="true">
        <rect width="36" height="36" rx="9" fill="#0B1F44"/>
        <text x="18" y="22" text-anchor="middle" fill="#FFFFFF" font-family="Inter,Arial,sans-serif" font-weight="700" font-size="10.5" letter-spacing="0.06em">BTG</text>
      </svg>`,
    },
    {
      match: ["xp ", "xp investimentos", "rico", "clear"],
      exact: ["xp"],
      bg: "#111111",
      fg: "#F5C400",
      label: "XP",
      logoId: 202,
      svg: `<svg viewBox="0 0 36 36" width="100%" height="100%" aria-hidden="true">
        <rect width="36" height="36" rx="9" fill="#111111"/>
        <rect x="2" y="2" width="32" height="32" rx="7.5" fill="none" stroke="#F5C400" stroke-width="1.6"/>
        <text x="18" y="22.5" text-anchor="middle" fill="#FFFFFF" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="13">XP</text>
      </svg>`,
    },
    {
      match: ["sicoob"],
      bg: "#003641",
      fg: "#7DB61C",
      label: "Sicoob",
      logoId: 228,
      svg: `<svg viewBox="0 0 36 36" width="100%" height="100%" aria-hidden="true">
        <rect width="36" height="36" rx="9" fill="#003641"/>
        <polygon points="18,9 26.5,24 9.5,24" fill="none" stroke="#7DB61C" stroke-width="2.6" stroke-linejoin="round"/>
      </svg>`,
    },
    {
      match: ["sicredi"],
      bg: "#3FA110",
      fg: "#FFFFFF",
      label: "Sicredi",
      logoId: 227,
      svg: `<svg viewBox="0 0 36 36" width="100%" height="100%" aria-hidden="true">
        <rect width="36" height="36" rx="9" fill="#3FA110"/>
        <path d="M18 9L20.5 15.5L27 18L20.5 20.5L18 27L15.5 20.5L9 18L15.5 15.5L18 9Z" fill="#FFFFFF"/>
      </svg>`,
    },
    {
      match: ["pagbank", "pagseguro"],
      bg: "#00A868",
      fg: "#FFFFFF",
      label: "PagBank",
      svg: `<svg viewBox="0 0 36 36" width="100%" height="100%" aria-hidden="true">
        <rect width="36" height="36" rx="9" fill="#00A868"/>
        <circle cx="15" cy="18" r="6" fill="#FFCE00" opacity="0.9"/>
        <circle cx="21" cy="18" r="6" fill="#FFFFFF" opacity="0.88"/>
      </svg>`,
    },
    {
      match: ["neon"],
      bg: "#00A4D3",
      fg: "#FFFFFF",
      label: "Neon",
      svg: `<svg viewBox="0 0 36 36" width="100%" height="100%" aria-hidden="true">
        <rect width="36" height="36" rx="9" fill="#00A4D3"/>
        <circle cx="18" cy="18" r="7.5" fill="none" stroke="#FFFFFF" stroke-width="2.8"/>
      </svg>`,
    },
    {
      match: ["stone"],
      bg: "#00A868",
      fg: "#FFFFFF",
      label: "Stone",
      svg: `<svg viewBox="0 0 36 36" width="100%" height="100%" aria-hidden="true">
        <rect width="36" height="36" rx="9" fill="#00A868"/>
        <path d="M12 20.5C12 16 15.2 12.5 20.5 12.5C22.4 12.5 23.8 13.1 24.6 13.8L22.6 16.4C21.9 15.8 21.1 15.5 20.1 15.5C17.6 15.5 15.8 17.3 15.8 20.2C15.8 21.6 16.3 22.7 17.2 23.4H12.5C12.2 22.5 12 21.5 12 20.5Z" fill="#FFFFFF"/>
      </svg>`,
    },
  ];

  function resolveBankSpec(name, color) {
    const key = normalizeKey(name);
    for (const item of BANK_CATALOG) {
      if (item.exact && item.exact.includes(key)) return item;
      if (item.match.some((m) => key.includes(m))) return item;
    }

    const bg = safeHex(color, "#3b82f6");
    const words = String(name || "BK")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const initials =
      words.length >= 2
        ? `${words[0][0]}${words[1][0]}`.toUpperCase()
        : String(name || "BK").slice(0, 2).toUpperCase();

    return {
      bg,
      fg: "#FFFFFF",
      label: name || "Banco",
      svg: `<svg viewBox="0 0 36 36" width="100%" height="100%" aria-hidden="true">
        <rect width="36" height="36" rx="9" fill="${bg}"/>
        <text x="18" y="22.4" text-anchor="middle" fill="#FFFFFF" font-family="Inter,Arial,sans-serif" font-weight="700" font-size="12.5">${escHtml(initials)}</text>
      </svg>`,
    };
  }

  // Official institution logos served by Pluggy's CDN (the same ones the Pluggy Connect widget shows)
  const LOGO_CDN = "https://cdn.pluggy.ai/assets/connector-icons/";
  // Meu Pluggy is an aggregator: its icon is Pluggy's, never the bank's
  const AGGREGATOR_IMAGE_RE = /connector-icons\/200\.(svg|png)/i;

  function resolveLogoUrl(spec, imageUrl) {
    if (spec && spec.logoId) return `${LOGO_CDN}${spec.logoId}.svg`;
    const raw = String(imageUrl || "").trim();
    if (/^https:\/\//i.test(raw) && !AGGREGATOR_IMAGE_RE.test(raw)) return raw;
    return "";
  }

  function renderBankIconHtml(opts) {
    const { name = "Banco", color = "", imageUrl = "", size = 34, extraClass = "" } = opts || {};
    const spec = resolveBankSpec(name, color);
    const px = Math.max(18, Number(size) || 34);
    const title = escHtml(name || spec.label);
    const logoUrl = resolveLogoUrl(spec, imageUrl);

    if (logoUrl) {
      // Real logo on top; the local emblem stays underneath and shows if the image cannot load
      const cls = `mf-bank-emblem has-logo ${extraClass}`.trim();
      return `<span class="${cls}" style="width:${px}px;height:${px}px;--mf-bank-bg:${spec.bg};" title="${title}">${spec.svg}<img src="${escHtml(logoUrl)}" alt="${title}" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-mf-fallback="remove" /></span>`;
    }

    const cls = `mf-bank-emblem ${extraClass}`.trim();
    return `<span class="${cls}" style="width:${px}px;height:${px}px;--mf-bank-bg:${spec.bg};" title="${title}">${spec.svg}</span>`;
  }

  function renderMiniBadgeHtml(opts) {
    const { name = "", color = "", imageUrl = "" } = opts || {};
    if (!name) return "";
    const icon = renderBankIconHtml({ name, color, imageUrl, size: 18, extraClass: "mf-bank-emblem-mini" });
    return `<span class="mf-bank-mini-pill" title="${escHtml(name)}">${icon}<span class="mf-bank-mini-label">${escHtml(name)}</span></span>`;
  }

  // The CSP blocks inline onerror handlers: drop any image marked data-mf-fallback that fails to
  // load, so the local emblem (or initials) underneath shows instead of a broken image
  document.addEventListener(
    "error",
    (event) => {
      const img = event.target;
      if (!(img instanceof HTMLImageElement) || img.dataset.mfFallback !== "remove") return;
      const holder = img.parentNode;
      if (holder && holder.classList) holder.classList.remove("has-logo");
      img.remove();
    },
    true
  );

  window.MFBankIcons = {
    resolveBankSpec,
    resolveLogoUrl,
    renderBankIconHtml,
    renderMiniBadgeHtml,
  };
})();
