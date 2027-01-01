document.addEventListener("DOMContentLoaded", () => {
  const header = document.getElementById("nvHeader");
  const mobileBtn = document.getElementById("nvMobileMenuBtn");
  const mobileDrawer = document.getElementById("nvMobileDrawer");

  /* ===== Sticky Header Scroll State ===== */
  function syncHeaderScroll() {
    if (!header) return;
    header.classList.toggle("is-scrolled", window.scrollY > 12);
  }
  syncHeaderScroll();
  window.addEventListener("scroll", syncHeaderScroll, { passive: true });

  /* ===== Mobile Drawer ===== */
  if (mobileBtn && mobileDrawer) {
    mobileBtn.addEventListener("click", () => {
      const open = mobileDrawer.classList.toggle("is-open");
      mobileBtn.setAttribute("aria-expanded", open ? "true" : "false");
    });

    mobileDrawer.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        mobileDrawer.classList.remove("is-open");
        mobileBtn.setAttribute("aria-expanded", "false");
      });
    });

    document.addEventListener("click", (e) => {
      if (
        mobileDrawer.classList.contains("is-open") &&
        !mobileDrawer.contains(e.target) &&
        !mobileBtn.contains(e.target)
      ) {
        mobileDrawer.classList.remove("is-open");
        mobileBtn.setAttribute("aria-expanded", "false");
      }
    });
  }

  /* ===== Scroll Reveal (Staggered + Jump-Scroll Safe) ===== */
  const revealEls = Array.from(document.querySelectorAll(".nv-reveal"));

  function markVisible(el) {
    if (el.classList.contains("is-visible")) return;
    const delay = Number(el.dataset.revealDelay || 0);
    if (delay > 0) {
      el.style.transitionDelay = `${delay}ms`;
    }
    el.classList.add("is-visible");
  }

  function revealVisibleOrPassed() {
    const cutoff = window.innerHeight + 80;
    revealEls.forEach((el) => {
      if (el.classList.contains("is-visible")) return;
      const rect = el.getBoundingClientRect();
      if (rect.top <= cutoff) {
        markVisible(el);
      }
    });
  }

  if ("IntersectionObserver" in window && revealEls.length) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          markVisible(entry.target);
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.01, rootMargin: "100px 0px 100px 0px" }
    );
    revealEls.forEach((el) => observer.observe(el));
    revealVisibleOrPassed();
    window.addEventListener("scroll", revealVisibleOrPassed, { passive: true });
    window.addEventListener("resize", revealVisibleOrPassed, { passive: true });
  } else {
    revealEls.forEach(markVisible);
  }

  /* ===== Interactive Privacy Mode Mini-Demo ===== */
  const privacyDemo = document.getElementById("nvPrivacyDemo");
  const privacyDemoBtn = document.getElementById("nvPrivacyDemoBtn");
  if (privacyDemo && privacyDemoBtn) {
    privacyDemoBtn.addEventListener("click", () => {
      const blurred = privacyDemo.classList.toggle("is-blurred");
      privacyDemoBtn.innerHTML = blurred
        ? '<i class="fa-solid fa-eye me-1"></i>Mostrar'
        : '<i class="fa-solid fa-eye-slash me-1"></i>Ocultar';
      privacyDemoBtn.setAttribute("aria-pressed", blurred ? "true" : "false");
    });
  }

  /* ===== Interactive Showcase 0: Open Finance & Pending Approvals ===== */
  const ofShowcaseMap = {
    overview: {
      src: "assets/screenshots/open-finance-dark.png?v=42",
      url: "myfinance.app/open-finance",
      caption: "Contas bancárias e cartões de crédito separados com emblemas de cada banco",
    },
    bento: {
      src: "assets/screenshots/open-finance-bento.png?v=42",
      url: "myfinance.app/open-finance",
      caption: "Evolução do saldo, principais categorias, assinaturas recorrentes e despesas futuras",
    },
    pending: {
      src: "assets/screenshots/transactions-pending-dark.png?v=42",
      url: "myfinance.app/transactions#pending",
      caption: "Transações bancárias sem categoria aguardando sua aprovação em 1 clique",
    },
  };

  const ofShowcaseTabs = document.querySelectorAll("[data-of-showcase-tab]");
  const ofShotImg = document.getElementById("nvOfShotImg");
  const ofShotUrl = document.getElementById("nvOfShotUrl");
  const ofShotCaption = document.getElementById("nvOfShotCaption");

  ofShowcaseTabs.forEach((btn) => {
    btn.addEventListener("click", () => {
      const data = ofShowcaseMap[btn.dataset.ofShowcaseTab] || ofShowcaseMap.overview;
      ofShowcaseTabs.forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      if (ofShotImg) ofShotImg.src = data.src;
      if (ofShotUrl) ofShotUrl.textContent = data.url;
      if (ofShotCaption) ofShotCaption.textContent = data.caption;
    });
  });

  /* ===== Interactive Showcase A: Caixinhas & Real Screenshot Tabs ===== */
  const boxTabData = {
    cdi: {
      src: "assets/screenshots/boxes-dark.png?v=42",
      url: "myfinance.app/boxes",
      caption: "Reserva de Emergência (CDB 105% CDI) e Viagem Europa (LCI/LCA isento de IR)",
    },
    meta: {
      src: "assets/screenshots/dashboard-dark.png?v=42",
      url: "myfinance.app/dashboard",
      caption: "Saldo acumulado, contas bancárias integradas e vencimentos no painel principal",
    },
    extrato: {
      src: "assets/screenshots/box-statement.png",
      url: "myfinance.app/boxes#extrato",
      caption: "Extrato detalhado da caixinha com resumo, filtros, saldo acumulado e exportação CSV",
    },
  };

  const boxTabs = document.querySelectorAll("[data-box-tab]");
  const boxShotImg = document.getElementById("nvBoxShotImg");
  const boxShotUrl = document.getElementById("nvBoxShotUrl");
  const boxShotCaption = document.getElementById("nvBoxShotCaption");

  function renderBoxPreview(key) {
    const data = boxTabData[key] || boxTabData.cdi;
    if (boxShotImg) boxShotImg.src = data.src;
    if (boxShotUrl) boxShotUrl.textContent = data.url;
    if (boxShotCaption) boxShotCaption.textContent = data.caption;
  }

  boxTabs.forEach((btn) => {
    btn.addEventListener("click", () => {
      boxTabs.forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      renderBoxPreview(btn.dataset.boxTab);
    });
  });

  /* ===== Showcase B View Switcher (Real Screenshots + Live Demo) ===== */
  const parcelasBtns = document.querySelectorAll("[data-parcelas-view]");
  const parcelasShotPane = document.getElementById("nvParcelasShotPane");
  const parcelasShotImg = document.getElementById("nvParcelasShotImg");
  const parcelasDemoPane = document.getElementById("nvParcelasDemoPane");

  parcelasBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      parcelasBtns.forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      const mode = btn.dataset.parcelasView;
      if (mode === "demo") {
        if (parcelasShotPane) parcelasShotPane.hidden = true;
        if (parcelasDemoPane) parcelasDemoPane.hidden = false;
      } else {
        if (parcelasShotPane) parcelasShotPane.hidden = false;
        if (parcelasDemoPane) parcelasDemoPane.hidden = true;
        if (parcelasShotImg) {
          parcelasShotImg.src =
            mode === "table"
              ? "assets/screenshots/contas-light.png"
              : "assets/screenshots/parcelas-modal.png";
        }
      }
    });
  });

  /* ===== Showcase C View Switcher (Family + Dark/Light Dashboard) ===== */
  const familyBtns = document.querySelectorAll("[data-family-view]");
  const familyShotImg = document.getElementById("nvFamilyShotImg");
  const familyShotMap = {
    family: "assets/screenshots/family-dark.png",
    indicators: "assets/screenshots/dashboard-indicators-dark.png",
    light: "assets/screenshots/dashboard-light.png?v=42",
    dark: "assets/screenshots/dashboard-dark.png?v=42",
  };
  familyBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      familyBtns.forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      if (familyShotImg && familyShotMap[btn.dataset.familyView]) {
        familyShotImg.src = familyShotMap[btn.dataset.familyView];
      }
    });
  });

  /* ===== Deep-Dive Left Card Switcher (Página da Fatura / Meus Cartões) ===== */
  const cardsDeepBtns = document.querySelectorAll("[data-cards-deep-tab]");
  const cardsDeepImg = document.getElementById("nvCardsDeepImg");
  const cardsDeepUrl = document.getElementById("nvCardsDeepUrl");
  const cardsDeepTitle = document.getElementById("nvCardsDeepTitle");
  const cardsDeepDesc = document.getElementById("nvCardsDeepDesc");

  const cardsDeepMap = {
    detail: {
      src: "assets/screenshots/card-detail-dark.png?v=42",
      alt: "Página dedicada de Fatura do Cartão com linha do tempo, transações e categorias no MyFinance",
      url: "myfinance.app/card-detail",
      title: "Cartões compactos e página dedicada para cada fatura",
      desc: "Clique em qualquer cartão para abrir sua fatura completa com linha do tempo de 6 meses, transações agrupadas por dia, gastos por categoria e pagamento computado automaticamente ao sincronizar.",
    },
    grid: {
      src: "assets/screenshots/cards-dark.png?v=42",
      alt: "Tela real de Cartões compactos com barra de limite e status da fatura no MyFinance",
      url: "myfinance.app/cards",
      title: "Todos os seus cartões em uma grade compacta e organizada",
      desc: "Visualize limite total, limite usado, disponível, status da fatura e ícone de cada banco em cartões enxutos — sem poluição visual e com atualização em 1 clique.",
    },
  };

  cardsDeepBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const data = cardsDeepMap[btn.dataset.cardsDeepTab];
      if (!data) return;
      cardsDeepBtns.forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      if (cardsDeepImg) {
        cardsDeepImg.src = data.src;
        cardsDeepImg.alt = data.alt;
      }
      if (cardsDeepUrl) cardsDeepUrl.textContent = data.url;
      if (cardsDeepTitle) cardsDeepTitle.textContent = data.title;
      if (cardsDeepDesc) cardsDeepDesc.textContent = data.desc;
    });
  });

  /* ===== Deep-Dive Right Card Switcher (Pendentes / Orçamentos / Extrato CDI) ===== */
  const deepRightBtns = document.querySelectorAll("[data-deep-tab]");
  const deepRightImg = document.getElementById("nvDeepRightImg");
  const deepRightUrl = document.getElementById("nvDeepRightUrl");
  const deepRightTitle = document.getElementById("nvDeepRightTitle");
  const deepRightDesc = document.getElementById("nvDeepRightDesc");
  const deepRightLink = document.getElementById("nvDeepRightLink");

  const deepRightMap = {
    pending: {
      src: "assets/screenshots/transactions-pending-dark.png?v=42",
      alt: "Tela real de Lançamentos com aprovação rápida de transações bancárias sem categoria no MyFinance",
      url: "myfinance.app/transactions",
      title: "Aprovação de lançamentos bancários em 1 clique",
      desc: "Movimentações importadas do seu banco chegam direto nos lançamentos. Quando alguma vem sem categoria, ela aguarda sua aprovação com ícone do banco e aviso na barra superior — mantendo seus relatórios sempre organizados.",
      href: "transactions.html",
      linkText: "Abrir Lançamentos",
    },
    budgets: {
      src: "assets/screenshots/budgets-dark.png",
      alt: "Tela real de Orçamentos Mensais por categoria no MyFinance",
      url: "myfinance.app/budgets",
      title: "Tetos mensais por categoria com alertas claros",
      desc: "Defina limites mensais por categoria com alerta automático em 80% e 100%, enxergando exatamente quanto ainda pode gastar sem estourar o mês.",
      href: "budgets.html",
      linkText: "Abrir Orçamentos Mensais",
    },
    statement: {
      src: "assets/screenshots/box-statement.png",
      alt: "Tela real do Extrato Detalhado da Caixinha com saldo acumulado e CSV no MyFinance",
      url: "myfinance.app/boxes#extrato",
      title: "Extrato completo da caixinha com saldo acumulado",
      desc: "Consulte total depositado, resgatado e rendimentos líquidos, filtre por tipo de movimentação, veja o saldo após cada lançamento e exporte tudo em CSV.",
      href: "boxes.html",
      linkText: "Abrir Caixinhas & Extrato",
    },
  };

  deepRightBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.deepTab;
      const data = deepRightMap[key];
      if (!data) return;
      deepRightBtns.forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      if (deepRightImg) {
        deepRightImg.src = data.src;
        deepRightImg.alt = data.alt;
      }
      if (deepRightUrl) deepRightUrl.textContent = data.url;
      if (deepRightTitle) deepRightTitle.textContent = data.title;
      if (deepRightDesc) deepRightDesc.textContent = data.desc;
      if (deepRightLink) {
        deepRightLink.setAttribute("href", data.href);
        const span = deepRightLink.querySelector("span");
        if (span) span.textContent = data.linkText;
      }
    });
  });

  /* ===== Screenshot Lightbox ===== */
  const lightbox = document.getElementById("nvLightbox");
  const lightboxImg = document.getElementById("nvLightboxImg");
  const lightboxClose = document.getElementById("nvLightboxClose");

  function closeLightbox() {
    lightbox?.classList.remove("is-open");
  }

  document.querySelectorAll("[data-lightbox-img]").forEach((img) => {
    img.addEventListener("click", () => {
      if (!lightbox || !lightboxImg) return;
      lightboxImg.src = img.getAttribute("src") || "";
      lightboxImg.alt = img.getAttribute("alt") || "Captura de tela MyFinance";
      lightbox.classList.add("is-open");
    });
  });

  lightboxClose?.addEventListener("click", closeLightbox);
  lightbox?.addEventListener("click", (e) => {
    if (e.target === lightbox) closeLightbox();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeLightbox();
  });

  /* ===== Interactive Showcase B: Reverse Installments Demo ===== */
  const demoInstList = document.getElementById("nvDemoInstList");
  const demoAscBtn = document.getElementById("nvDemoAscBtn");
  const demoDescBtn = document.getElementById("nvDemoDescBtn");
  const demoPaidBadge = document.getElementById("nvDemoPaidBadge");

  const demoInstallments = [
    { num: 5, due: "12/09/2026", value: "R$ 218,95", paid: false },
    { num: 6, due: "12/10/2026", value: "R$ 218,95", paid: false },
    { num: 10, due: "12/02/2027", value: "R$ 218,95", paid: false },
    { num: 11, due: "12/03/2027", value: "R$ 218,95", paid: false },
  ];
  let demoOrder = "desc";

  function renderDemoInstallments() {
    if (!demoInstList) return;
    const paidExtra = demoInstallments.filter((i) => i.paid).length;
    if (demoPaidBadge) {
      demoPaidBadge.textContent = `${4 + paidExtra}/11 pagas`;
    }
    demoAscBtn?.classList.toggle("is-active", demoOrder === "asc");
    demoDescBtn?.classList.toggle("is-active", demoOrder === "desc");

    const ordered = [...demoInstallments].sort((a, b) =>
      demoOrder === "desc" ? b.num - a.num : a.num - b.num
    );

    demoInstList.innerHTML = ordered
      .map((item) => {
        const tag = item.paid
          ? '<span class="nv-mock-chip green">Paga</span>'
          : item.num === 11
            ? '<span class="nv-mock-chip amber">Última</span>'
            : item.num === 5
              ? '<span class="nv-mock-chip blue">Próxima</span>'
              : "";
        return `
          <div class="nv-demo-inst-row ${item.paid ? "is-paid" : ""}">
            <div>
              <div style="font-weight:700;display:flex;align-items:center;gap:6px">
                <span>Parcela ${item.num}/11</span>
                ${tag}
              </div>
              <div class="nv-mono" style="font-size:0.72rem;color:rgba(255,255,255,0.55)">Venc. ${item.due}</div>
            </div>
            <div style="display:flex;align-items:center;gap:10px">
              <strong class="nv-mono">${item.value}</strong>
              <button type="button" class="nv-demo-pay-btn" data-demo-pay="${item.num}">
                ${item.paid ? "Desfazer" : "Pagar"}
              </button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  demoAscBtn?.addEventListener("click", () => {
    demoOrder = "asc";
    renderDemoInstallments();
  });
  demoDescBtn?.addEventListener("click", () => {
    demoOrder = "desc";
    renderDemoInstallments();
  });
  demoInstList?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-demo-pay]");
    if (!btn) return;
    const num = Number(btn.dataset.demoPay);
    const target = demoInstallments.find((i) => i.num === num);
    if (target) {
      target.paid = !target.paid;
      renderDemoInstallments();
    }
  });
  renderDemoInstallments();

  /* ===== FAQ Accordion ===== */
  const faqItems = document.querySelectorAll(".nv-faq-item");
  faqItems.forEach((item) => {
    const btn = item.querySelector(".nv-faq-q");
    if (!btn) return;
    btn.addEventListener("click", () => {
      const wasOpen = item.classList.contains("is-open");
      faqItems.forEach((other) => {
        other.classList.remove("is-open");
        other.querySelector(".nv-faq-q")?.setAttribute("aria-expanded", "false");
      });
      if (!wasOpen) {
        item.classList.add("is-open");
        btn.setAttribute("aria-expanded", "true");
      }
    });
  });

  /* ===== Smart CTA label if user already has session token ===== */
  try {
    const hasToken = Boolean(localStorage.getItem("token"));
    if (hasToken) {
      document.querySelectorAll("[data-dashboard-cta-label]").forEach((el) => {
        el.textContent = "Abrir Dashboard";
      });
    }
  } catch {
    // ignore storage errors
  }
});
