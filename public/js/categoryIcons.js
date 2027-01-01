(function initCategoryIconsHelper() {
  const CATALOG = [
    { icon: "fa-utensils", label: "Alimentação restaurante comida" },
    { icon: "fa-cart-shopping", label: "Supermercado compras mercado" },
    { icon: "fa-mug-hot", label: "Café padaria lanche" },
    { icon: "fa-pizza-slice", label: "Delivery pizza fast food" },
    { icon: "fa-burger", label: "Lanche hamburguer refeição" },
    { icon: "fa-house", label: "Moradia casa aluguel lar" },
    { icon: "fa-bolt", label: "Energia elétrica luz conta" },
    { icon: "fa-droplet", label: "Água saneamento conta" },
    { icon: "fa-wifi", label: "Internet fibra telefone" },
    { icon: "fa-fire", label: "Gás aquecimento cozinha" },
    { icon: "fa-couch", label: "Móveis decoração casa" },
    { icon: "fa-car", label: "Carro transporte veículo" },
    { icon: "fa-gas-pump", label: "Combustível gasolina etanol" },
    { icon: "fa-bus", label: "Ônibus transporte público" },
    { icon: "fa-taxi", label: "Uber 99 táxi corrida" },
    { icon: "fa-train", label: "Metrô trem passagem" },
    { icon: "fa-bicycle", label: "Bicicleta mobilidade" },
    { icon: "fa-plane", label: "Viagem avião voo férias" },
    { icon: "fa-hotel", label: "Hotel hospedagem diária" },
    { icon: "fa-umbrella-beach", label: "Lazer praia férias turismo" },
    { icon: "fa-heart-pulse", label: "Saúde médico plano" },
    { icon: "fa-pills", label: "Farmácia remédio medicamento" },
    { icon: "fa-dumbbell", label: "Academia treino esporte" },
    { icon: "fa-graduation-cap", label: "Educação faculdade escola" },
    { icon: "fa-book", label: "Livros cursos estudo" },
    { icon: "fa-film", label: "Cinema streaming filmes" },
    { icon: "fa-tv", label: "TV assinatura séries" },
    { icon: "fa-gamepad", label: "Jogos games entretenimento" },
    { icon: "fa-music", label: "Música spotify shows" },
    { icon: "fa-headphones", label: "Áudio podcast assinatura" },
    { icon: "fa-shirt", label: "Roupas vestuário moda" },
    { icon: "fa-bag-shopping", label: "Compras shopping loja" },
    { icon: "fa-gift", label: "Presentes aniversário doação" },
    { icon: "fa-paw", label: "Pet cachorro gato veterinário" },
    { icon: "fa-baby", label: "Bebê filhos família" },
    { icon: "fa-scissors", label: "Beleza salão barbearia" },
    { icon: "fa-wand-magic-sparkles", label: "Estética cuidados pessoais" },
    { icon: "fa-briefcase", label: "Trabalho empresa escritório" },
    { icon: "fa-money-bill-wave", label: "Salário renda dinheiro" },
    { icon: "fa-sack-dollar", label: "Lucro bônus proventos" },
    { icon: "fa-coins", label: "Rendimento dividendos extra" },
    { icon: "fa-piggy-bank", label: "Reserva caixinha economia" },
    { icon: "fa-chart-line", label: "Investimentos ações bolsa" },
    { icon: "fa-credit-card", label: "Cartão de crédito fatura" },
    { icon: "fa-receipt", label: "Crediário boleto recibo" },
    { icon: "fa-file-invoice-dollar", label: "Imposto conta boleto taxa" },
    { icon: "fa-landmark", label: "Banco financiamento empréstimo" },
    { icon: "fa-percent", label: "Juros tarifas cashback" },
    { icon: "fa-calculator", label: "Contabilidade planejamento" },
    { icon: "fa-wallet", label: "Carteira pagamentos saldo" },
    { icon: "fa-mobile-screen", label: "Celular recarga app" },
    { icon: "fa-laptop-code", label: "Freelance tecnologia software" },
    { icon: "fa-laptop", label: "Computador notebook trabalho" },
    { icon: "fa-microchip", label: "Tecnologia eletrônicos hardware" },
    { icon: "fa-camera", label: "Fotografia equipamento" },
    { icon: "fa-wrench", label: "Manutenção reparo oficina" },
    { icon: "fa-hammer", label: "Reforma obra construção" },
    { icon: "fa-truck", label: "Frete mudança entrega" },
    { icon: "fa-store", label: "Comércio loja fornecedor" },
    { icon: "fa-building", label: "Condomínio empresa aluguel" },
    { icon: "fa-shield-halved", label: "Seguro proteção previdência" },
    { icon: "fa-scale-balanced", label: "Jurídico taxas tributos" },
    { icon: "fa-hand-holding-heart", label: "Doação caridade ajuda" },
    { icon: "fa-church", label: "Dízimo oferta comunidade" },
    { icon: "fa-ticket", label: "Eventos ingressos passeio" },
    { icon: "fa-repeat", label: "Assinatura recorrência mensal" },
    { icon: "fa-box", label: "Encomendas caixas compras" },
    { icon: "fa-seedling", label: "Jardim plantas sustentabilidade" },
    { icon: "fa-star", label: "Favorito destaque meta" },
    { icon: "fa-bookmark", label: "Planejado reservado" },
    { icon: "fa-tag", label: "Geral categoria etiqueta" },
    { icon: "fa-tags", label: "Categorias diversas" },
  ];

  const COLORS = [
    "#3b82f6",
    "#6366f1",
    "#8b5cf6",
    "#a855f7",
    "#ec4899",
    "#f43f5e",
    "#ef4444",
    "#f97316",
    "#f59e0b",
    "#eab308",
    "#84cc16",
    "#22c55e",
    "#10b981",
    "#14b8a6",
    "#06b6d4",
    "#64748b",
  ];

  const DEFAULTS_BY_NAME = [
    { match: /sal[aá]rio|renda|holerite/i, icon: "fa-money-bill-wave", color: "#10b981" },
    { match: /freelance|bico|consultoria/i, icon: "fa-laptop-code", color: "#06b6d4" },
    { match: /rendimento|dividendo|juro/i, icon: "fa-chart-line", color: "#22c55e" },
    { match: /aliment|mercado|restaur|lanche/i, icon: "fa-utensils", color: "#f59e0b" },
    { match: /morad|aluguel|condom|casa/i, icon: "fa-house", color: "#8b5cf6" },
    { match: /transp|uber|combust|carro|onibus/i, icon: "fa-car", color: "#3b82f6" },
    { match: /lazer|cinema|entreten|jogo/i, icon: "fa-film", color: "#ec4899" },
    { match: /sa[uú]de|farm|m[eé]dic/i, icon: "fa-heart-pulse", color: "#ef4444" },
    { match: /credi[aá]rio|parcela|boleto/i, icon: "fa-receipt", color: "#64748b" },
    { match: /cart[aã]o|cr[eé]dito|fatura/i, icon: "fa-credit-card", color: "#6366f1" },
    { match: /tecnol|eletr[oô]n|software/i, icon: "fa-microchip", color: "#14b8a6" },
    { match: /viagem|hotel|passagem/i, icon: "fa-plane", color: "#0ea5e9" },
    { match: /educa|curso|livro/i, icon: "fa-graduation-cap", color: "#a855f7" },
    { match: /caixinha|reserva/i, icon: "fa-piggy-bank", color: "#22c55e" },
    { match: /assinat|stream/i, icon: "fa-repeat", color: "#ec4899" },
  ];

  function escapeHtml(str) {
    return String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function sanitizeIcon(icon, fallbackName = "") {
    const raw = String(icon || "").trim();
    if (/^fa-[a-z0-9-]+$/i.test(raw)) return raw;
    const found = DEFAULTS_BY_NAME.find((entry) => entry.match.test(String(fallbackName || "")));
    return found ? found.icon : "fa-tag";
  }

  function sanitizeColor(color, fallbackName = "") {
    const raw = String(color || "").trim();
    if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw.toLowerCase();
    const found = DEFAULTS_BY_NAME.find((entry) => entry.match.test(String(fallbackName || "")));
    return found ? found.color : "#3b82f6";
  }

  function resolveMeta(categoryOrName, categoryMap = null) {
    if (categoryOrName && typeof categoryOrName === "object") {
      const name = String(categoryOrName.name || categoryOrName.category || "Sem categoria").trim();
      return {
        name,
        icon: sanitizeIcon(categoryOrName.icon, name),
        color: sanitizeColor(categoryOrName.color, name),
      };
    }

    const name = String(categoryOrName || "Sem categoria").trim() || "Sem categoria";
    let matched = null;
    if (categoryMap instanceof Map) {
      matched = categoryMap.get(name.toLowerCase()) || null;
    } else if (Array.isArray(categoryMap)) {
      matched = categoryMap.find((c) => String(c?.name || "").trim().toLowerCase() === name.toLowerCase()) || null;
    }

    return {
      name,
      icon: sanitizeIcon(matched?.icon, name),
      color: sanitizeColor(matched?.color, name),
    };
  }

  function buildCategoryMap(categories) {
    const map = new Map();
    if (!Array.isArray(categories)) return map;
    categories.forEach((cat) => {
      const key = String(cat?.name || "").trim().toLowerCase();
      if (key) map.set(key, cat);
    });
    return map;
  }

  function renderBadgeHtml(categoryOrName, categoryMap = null, options = {}) {
    const meta = resolveMeta(categoryOrName, categoryMap);
    const showName = options.showName !== false;
    const sizeClass = options.size === "lg" ? "is-lg" : options.size === "sm" ? "is-sm" : "";
    const safeColor = escapeHtml(meta.color);
    const safeIcon = escapeHtml(meta.icon);
    const safeName = escapeHtml(meta.name);

    return `
      <span class="mf-cat-badge ${sizeClass}" style="--mf-cat-color: ${safeColor};">
        <span class="mf-cat-icon-box" aria-hidden="true">
          <i class="fa-solid ${safeIcon}"></i>
        </span>
        ${showName ? `<span class="mf-cat-badge-name">${safeName}</span>` : ""}
      </span>
    `;
  }

  function mountPicker(containerEl, initial = {}) {
    if (!containerEl) return null;

    let state = {
      icon: sanitizeIcon(initial.icon, initial.name),
      color: sanitizeColor(initial.color, initial.name),
      name: String(initial.name || "").trim(),
      search: "",
    };

    const onChange = typeof initial.onChange === "function" ? initial.onChange : null;

    containerEl.innerHTML = `
      <div class="mf-cat-picker">
        <div class="mf-cat-picker-preview-row">
          <span class="small text-muted">Pré-visualização</span>
          <div class="js-cat-preview"></div>
        </div>

        <div class="mf-cat-picker-block">
          <div class="mf-cat-picker-label-row">
            <label class="form-label mb-0">Cor</label>
            <div class="mf-cat-custom-color-wrap">
              <input type="color" class="form-control form-control-color mf-cat-color-input js-cat-color-input" title="Escolher cor personalizada" aria-label="Cor personalizada" />
              <code class="mf-cat-color-hex js-cat-color-hex"></code>
            </div>
          </div>
          <div class="mf-cat-color-grid js-cat-color-grid" role="radiogroup" aria-label="Cores da categoria"></div>
        </div>

        <div class="mf-cat-picker-block">
          <div class="mf-cat-picker-label-row">
            <label class="form-label mb-0">Ícone</label>
            <span class="small text-muted js-cat-icon-code"></span>
          </div>
          <div class="input-group input-group-sm mb-2">
            <span class="input-group-text"><i class="fa-solid fa-magnifying-glass"></i></span>
            <input type="search" class="form-control js-cat-icon-search" placeholder="Buscar ícone (ex: comida, casa, carro...)" autocomplete="off" />
          </div>
          <div class="mf-cat-icon-grid js-cat-icon-grid" role="radiogroup" aria-label="Ícones da categoria"></div>
        </div>
      </div>
    `;

    const previewWrap = containerEl.querySelector(".js-cat-preview");
    const colorGrid = containerEl.querySelector(".js-cat-color-grid");
    const colorInput = containerEl.querySelector(".js-cat-color-input");
    const colorHexLabel = containerEl.querySelector(".js-cat-color-hex");
    const iconCodeLabel = containerEl.querySelector(".js-cat-icon-code");
    const searchInput = containerEl.querySelector(".js-cat-icon-search");
    const iconGrid = containerEl.querySelector(".js-cat-icon-grid");

    function notify() {
      if (onChange) onChange({ icon: state.icon, color: state.color });
    }

    function renderPreview() {
      if (!previewWrap) return;
      previewWrap.innerHTML = renderBadgeHtml({
        name: state.name || "Exemplo",
        icon: state.icon,
        color: state.color,
      });
      if (colorInput) colorInput.value = state.color;
      if (colorHexLabel) colorHexLabel.textContent = state.color.toUpperCase();
      if (iconCodeLabel) iconCodeLabel.textContent = state.icon;
    }

    function renderColors() {
      if (!colorGrid) return;
      colorGrid.innerHTML = COLORS.map((hex) => {
        const active = hex.toLowerCase() === state.color.toLowerCase();
        return `
          <button
            type="button"
            class="mf-cat-color-swatch ${active ? "is-active" : ""}"
            data-color="${hex}"
            style="--swatch-color: ${hex};"
            aria-label="Cor ${hex}"
            aria-checked="${active ? "true" : "false"}"
            role="radio"
          ></button>
        `;
      }).join("");
    }

    function renderIcons() {
      if (!iconGrid) return;
      const q = state.search.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const filtered = q
        ? CATALOG.filter((item) => {
            const hay = `${item.icon} ${item.label}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
            return hay.includes(q);
          })
        : CATALOG;

      if (!filtered.length) {
        iconGrid.innerHTML = '<div class="text-muted small py-2 px-1">Nenhum ícone encontrado.</div>';
        return;
      }

      iconGrid.innerHTML = filtered
        .map((item) => {
          const active = item.icon === state.icon;
          return `
            <button
              type="button"
              class="mf-cat-icon-btn ${active ? "is-active" : ""}"
              data-icon="${escapeHtml(item.icon)}"
              title="${escapeHtml(item.label)}"
              aria-label="${escapeHtml(item.label)}"
              aria-checked="${active ? "true" : "false"}"
              role="radio"
            >
              <i class="fa-solid ${escapeHtml(item.icon)}"></i>
            </button>
          `;
        })
        .join("");
    }

    colorGrid?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-color]");
      if (!btn) return;
      state.color = sanitizeColor(btn.dataset.color);
      renderColors();
      renderPreview();
      notify();
    });

    colorInput?.addEventListener("input", () => {
      state.color = sanitizeColor(colorInput.value);
      renderColors();
      renderPreview();
      notify();
    });

    iconGrid?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-icon]");
      if (!btn) return;
      state.icon = sanitizeIcon(btn.dataset.icon);
      renderIcons();
      renderPreview();
      notify();
    });

    searchInput?.addEventListener("input", () => {
      state.search = searchInput.value || "";
      renderIcons();
    });

    renderColors();
    renderIcons();
    renderPreview();

    return {
      getValue() {
        return { icon: state.icon, color: state.color };
      },
      setValue(next = {}) {
        if (next.icon !== undefined) state.icon = sanitizeIcon(next.icon, next.name || state.name);
        if (next.color !== undefined) state.color = sanitizeColor(next.color, next.name || state.name);
        if (next.name !== undefined) state.name = String(next.name || "").trim();
        renderColors();
        renderIcons();
        renderPreview();
      },
      setPreviewName(name) {
        state.name = String(name || "").trim();
        renderPreview();
      },
    };
  }

  window.MFCategoryIcons = {
    CATALOG,
    COLORS,
    sanitizeIcon,
    sanitizeColor,
    resolveMeta,
    buildCategoryMap,
    renderBadgeHtml,
    mountPicker,
  };
})();
