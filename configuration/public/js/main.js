/* ═══════════════════════════════════════════════════════════
   PayGG Main JS
   ═══════════════════════════════════════════════════════════ */

(function () {
  "use strict";

  // ── Page Transition ─────────────────────────────────────
  const pt = document.getElementById("pageTransition");
  function triggerTransition(href) {
    if (!pt || !href || href.startsWith("#") || href.startsWith("mailto") || href.startsWith("tel")) return false;
    try { const u = new URL(href, location.origin); if (u.origin !== location.origin) return false; } catch { return false; }
    pt.classList.add("active");
    setTimeout(() => { window.location.href = href; }, 220);
    return true;
  }
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[href]");
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || a.target === "_blank") return;
    if (triggerTransition(a.href)) e.preventDefault();
  });
  window.addEventListener("pageshow", () => { if (pt) pt.classList.remove("active"); });

  // ── Mobile Nav ──────────────────────────────────────────
  const hamburger     = document.getElementById("navHamburger");
  const mobileDrawer  = document.getElementById("mobileNavDrawer");
  const mobileOverlay = document.getElementById("mobileNavOverlay");
  const mobileClose   = document.getElementById("mobileNavClose");

  function openMobileNav()  { mobileDrawer?.classList.add("open"); mobileOverlay?.classList.add("open"); document.body.style.overflow = "hidden"; }
  function closeMobileNav() { mobileDrawer?.classList.remove("open"); mobileOverlay?.classList.remove("open"); document.body.style.overflow = ""; }

  hamburger?.addEventListener("click", openMobileNav);
  mobileClose?.addEventListener("click", closeMobileNav);
  mobileOverlay?.addEventListener("click", closeMobileNav);

  // ── Navbar scroll effect ─────────────────────────────────
  const navbar = document.getElementById("navbar");
  window.addEventListener("scroll", () => {
    if (navbar) navbar.style.borderBottomColor = window.scrollY > 20 ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.07)";
  }, { passive: true });

  // ── Scroll to top ────────────────────────────────────────
  const scrollBtn = document.getElementById("scrollTopBtn");
  window.addEventListener("scroll", () => {
    scrollBtn?.classList.toggle("visible", window.scrollY > 400);
  }, { passive: true });
  scrollBtn?.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));

  // ── Search ────────────────────────────────────────────────
  const searchInput   = document.getElementById("searchInput");
  const searchResults = document.getElementById("searchResults");
  let   searchTimer;

  if (searchInput && searchResults) {
    searchInput.addEventListener("input", () => {
      clearTimeout(searchTimer);
      const q = searchInput.value.trim();
      if (!q) { searchResults.innerHTML = ""; searchResults.classList.remove("open"); return; }
      searchTimer = setTimeout(async () => {
        try {
          const r = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
          const data = await r.json();
          if (!data.length) {
            searchResults.innerHTML = `<div class="search-result-item" style="color:var(--text-dim)">No results found</div>`;
            searchResults.classList.add("open");
            return;
          }
          searchResults.innerHTML = data.map(p => `
            <a href="/products/${encodeURIComponent(p.slug)}" class="search-result-item">
              <img src="${p.image || '/images/placeholder.png'}" class="search-result-img" alt="" onerror="this.src='/images/placeholder.png'"/>
              <div>
                <div class="search-result-name">${esc(p.name)}</div>
                ${p.category ? `<div class="search-result-cat">${esc(p.category)}</div>` : ""}
              </div>
            </a>
          `).join("");
          searchResults.classList.add("open");
        } catch { /* ignore */ }
      }, 280);
    });

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".nav-search-wrap")) {
        searchResults.classList.remove("open");
      }
    });

    searchInput.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { searchResults.classList.remove("open"); searchInput.blur(); }
      if (e.key === "Enter") {
        const first = searchResults.querySelector(".search-result-item[href]");
        if (first) { first.click(); }
        else if (searchInput.value.trim()) { window.location.href = `/products?q=${encodeURIComponent(searchInput.value.trim())}`; }
      }
    });
  }

  function esc(str) {
    return String(str).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
  }

  // ── Toast ─────────────────────────────────────────────────
  function showToast(msg, type = "info", duration = 3500) {
    let container = document.querySelector(".toast-container");
    if (!container) {
      container = document.createElement("div");
      container.className = "toast-container";
      document.body.appendChild(container);
    }
    const icons = { success: "fas fa-check-circle", error: "fas fa-exclamation-circle", info: "fas fa-info-circle" };
    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `<i class="${icons[type] || icons.info}"></i><span>${esc(msg)}</span>`;
    container.appendChild(toast);
    setTimeout(() => { toast.style.opacity = "0"; toast.style.transform = "translateX(20px)"; toast.style.transition = "all 0.3s"; setTimeout(() => toast.remove(), 300); }, duration);
  }
  window.showToast = showToast;

  // ── Buy Now (Product Detail Page) ─────────────────────────
  const productDataEl = document.getElementById("productData");
  if (productDataEl) {
    let productData;
    try { productData = JSON.parse(productDataEl.textContent); } catch { productData = null; }

    if (productData) {
      const optionBtns  = document.querySelectorAll(".option-btn");
      const qtyMinus    = document.getElementById("qtyMinus");
      const qtyPlus     = document.getElementById("qtyPlus");
      const qtyValue    = document.getElementById("qtyValue");
      const totalPriceEl= document.getElementById("totalPrice");
      const buyNowBtn   = document.getElementById("buyNowBtn");

      let selectedIdx = 0;
      let quantity    = 1;

      function updatePrice() {
        const opt = productData.options?.[selectedIdx];
        if (!opt || !totalPriceEl) return;
        const total = (opt.price * quantity).toFixed(2);
        totalPriceEl.textContent = `$${total}`;
      }

      optionBtns.forEach((btn, i) => {
        btn.addEventListener("click", () => {
          optionBtns.forEach(b => b.classList.remove("selected"));
          btn.classList.add("selected");
          selectedIdx = i;
          updatePrice();
        });
      });

      qtyMinus?.addEventListener("click", () => {
        if (quantity > 1) { quantity--; if (qtyValue) qtyValue.textContent = quantity; updatePrice(); }
      });
      qtyPlus?.addEventListener("click", () => {
        if (quantity < 99) { quantity++; if (qtyValue) qtyValue.textContent = quantity; updatePrice(); }
      });

      if (buyNowBtn) {
        buyNowBtn.addEventListener("click", async () => {
          const opt = productData.options?.[selectedIdx];
          if (!opt) { showToast("Please select an option.", "error"); return; }

          buyNowBtn.disabled = true;
          buyNowBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processing…';

          try {
            const res = await fetch("/checkout/initiate", {
              method:  "POST",
              headers: { "Content-Type": "application/x-www-form-urlencoded" },
              body:    new URLSearchParams({
                productId: productData._id,
                optionIndex: selectedIdx,
                quantity,
              }).toString(),
            });
            const data = await res.json();
            if (data.ok && data.redirect) {
              triggerTransition(data.redirect) || (window.location.href = data.redirect);
            } else if (data.redirect && !data.ok) {
              // e.g. need to login
              showToast(data.message || "Please log in first.", "error");
              setTimeout(() => { window.location.href = data.redirect; }, 1200);
            } else {
              showToast(data.message || "Could not start checkout. Try again.", "error");
              buyNowBtn.disabled = false;
              buyNowBtn.innerHTML = '<i class="fas fa-shopping-cart"></i> Buy Now';
            }
          } catch {
            showToast("Network error. Please try again.", "error");
            buyNowBtn.disabled = false;
            buyNowBtn.innerHTML = '<i class="fas fa-shopping-cart"></i> Buy Now';
          }
        });
      }
    }
  }

  // ── Extra fields on product page (if any) ─────────────────
  // (extra field rendering handled server-side in checkout view)

  // ── Animate on scroll ─────────────────────────────────────
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) { entry.target.classList.add("visible"); io.unobserve(entry.target); }
      });
    }, { threshold: 0.1 });
    document.querySelectorAll(".product-card, .review-card, .trust-item, .stat-card").forEach(el => {
      el.style.opacity = "0"; el.style.transform = "translateY(16px)"; el.style.transition = "opacity 0.4s ease, transform 0.4s ease";
      io.observe(el);
    });
    document.querySelectorAll(".visible").forEach(el => { el.style.opacity = "1"; el.style.transform = "none"; });
  }
  // Quick override: mark visible
  setTimeout(() => {
    document.querySelectorAll(".product-card, .review-card, .trust-item, .stat-card").forEach(el => {
      el.style.opacity = "1"; el.style.transform = "none";
    });
  }, 100);

})();
