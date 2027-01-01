document.addEventListener("DOMContentLoaded", () => {
  /* ===== Theme Init & Toggle ===== */
  const root = document.documentElement;
  const themeBtn = document.getElementById("lgThemeBtn");
  const printBtn = document.getElementById("lgPrintBtn");
  const tocDetails = document.querySelector(".lg-toc-details");

  function resolveTheme() {
    try {
      const saved = localStorage.getItem("theme");
      if (saved === "light" || saved === "dark") return saved;
    } catch {}
    return "dark";
  }

  function applyTheme(theme) {
    root.setAttribute("data-bs-theme", theme);
    if (themeBtn) {
      themeBtn.innerHTML =
        theme === "light"
          ? '<i class="fa-solid fa-moon" aria-hidden="true"></i><span>Escuro</span>'
          : '<i class="fa-solid fa-sun" aria-hidden="true"></i><span>Claro</span>';
    }
  }

  applyTheme(resolveTheme());

  themeBtn?.addEventListener("click", () => {
    const current = root.getAttribute("data-bs-theme") === "light" ? "light" : "dark";
    const next = current === "light" ? "dark" : "light";
    try {
      localStorage.setItem("theme", next);
    } catch {}
    applyTheme(next);
  });

  printBtn?.addEventListener("click", () => {
    window.print();
  });

  /* ===== Responsive Collapsible TOC ===== */
  const desktopMq = window.matchMedia("(min-width: 901px)");
  function syncTocOpenState() {
    if (!tocDetails) return;
    if (desktopMq.matches) {
      tocDetails.setAttribute("open", "");
    } else {
      tocDetails.removeAttribute("open");
    }
  }
  syncTocOpenState();
  desktopMq.addEventListener?.("change", syncTocOpenState);

  /* ===== Scroll Spy on Table of Contents ===== */
  const tocLinks = Array.from(document.querySelectorAll(".lg-toc a[href^='#']"));
  const sections = tocLinks
    .map((a) => document.querySelector(a.getAttribute("href")))
    .filter(Boolean);

  tocLinks.forEach((link) => {
    link.addEventListener("click", () => {
      if (tocDetails && !desktopMq.matches) {
        tocDetails.removeAttribute("open");
      }
    });
  });

  if ("IntersectionObserver" in window && sections.length) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const id = `#${entry.target.id}`;
          tocLinks.forEach((a) => a.classList.toggle("is-active", a.getAttribute("href") === id));
        });
      },
      { rootMargin: "-18% 0px -68% 0px", threshold: 0.05 }
    );
    sections.forEach((sec) => observer.observe(sec));
  }
});
