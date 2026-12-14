/**
 * Servicio Integral PV C.A. — Lógica de Autenticación, Portal de Cliente y Panel Admin
 * Funciona con Supabase (Auth + PostgreSQL + RLS) e incluye Modo Demo mientras se configuran las claves.
 */

const portalState = {
  demoMode: null, // null | "cliente" | "admin"
  user: null,
  profile: null,
  adminQuoteFilter: "todas", // "todas" | "pendiente" | "contactado" | "cerrado" | "descartado"
  adminMaintOnly: false,
  demoQuotes: [
    {
      id: 101,
      cliente_nombre: "Carlos Mendoza",
      cliente_telefono: "0414-555-1020",
      modalidad: "Alquiler Mensual",
      inmueble: "Local Comercial / Oficina",
      camaras: 8,
      tecnologia: "IP Alta Definición (2MP–4MP)",
      grabador: "NVR de 8 canales",
      disco_tb: 4,
      extras: "Control de Acceso Biométrico",
      zona: "Chacao, Caracas",
      rango_min: 270,
      rango_max: 320,
      estado: "pendiente",
      created_at: new Date().toISOString(),
    },
    {
      id: 102,
      cliente_nombre: "María Eugenia R.",
      cliente_telefono: "0412-555-8831",
      modalidad: "Financiamiento",
      inmueble: "Casa / Apartamento",
      camaras: 4,
      tecnologia: "Analógica HD 1080p",
      grabador: "DVR de 4 canales",
      disco_tb: 2,
      extras: "Alarma / Sirena Estroboscópica",
      zona: "El Cafetal, Caracas",
      rango_min: 430,
      rango_max: 515,
      estado: "contactado",
      created_at: new Date(Date.now() - 86400000 * 2).toISOString(),
    },
  ],
  demoInstallations: [
    {
      id: 201,
      cliente_nombre: "Res. Parque Ávila (Torre B)",
      cliente_telefono: "0414-555-9012",
      client_email: "cliente@demo.com",
      direccion_zona: "Chacao, Caracas",
      modalidad: "Alquiler Mensual",
      equipos_resumen: "8 Cámaras IP 4MP + NVR 8CH + Disco 4TB + UPS 1000VA",
      seriales: "NVR-DS7608-9941 · CAM-01 al 08",
      fecha_instalacion: "2026-06-15",
      garantia_hasta: "2027-06-15",
      proximo_mantenimiento: "2026-12-28",
      estado: "activa",
    },
  ],
  demoTickets: [
    {
      id: 301,
      cliente_nombre: "Carlos Mendoza",
      cliente_telefono: "0414-555-1020",
      asunto: "Reconfigurar app en teléfono nuevo",
      descripcion: "Cambié de celular y necesito volver a vincular la vista en vivo de las 8 cámaras.",
      estado: "abierta",
      created_at: new Date().toISOString(),
    },
  ],
};

/* =========================================================================
   Utilidades
   ========================================================================= */
function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatoFecha(iso) {
  if (!iso) return "Por definir";
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("es-VE", { day: "2-digit", month: "short", year: "numeric" });
}

function mostrarAlerta(el, texto, tipo = "info") {
  if (!el) return;
  el.textContent = texto;
  el.className = `portal-alert portal-alert-${tipo}`;
}

function ocultarAlerta(el) {
  if (!el) return;
  el.className = "portal-alert is-hidden";
  el.textContent = "";
}

function inicializarTemaPortal() {
  const toggle = document.getElementById("theme-toggle");
  if (!toggle) return;
  const STORAGE_KEY = "sipv-theme";
  const root = document.documentElement;
  const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");

  const getTheme = () => {
    const attr = root.getAttribute("data-theme");
    if (attr === "dark" || attr === "light") return attr;
    return mediaQuery.matches ? "dark" : "light";
  };

  const applyTheme = (tema, save = false) => {
    root.setAttribute("data-theme", tema);
    const isDark = tema === "dark";
    toggle.setAttribute("aria-pressed", String(isDark));
    toggle.setAttribute("aria-label", isDark ? "Cambiar a modo claro" : "Cambiar a modo nocturno");
    const labelEl = toggle.querySelector(".theme-toggle-label");
    if (labelEl) labelEl.textContent = isDark ? "Claro" : "Nocturno";
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute("content", isDark ? "#05070d" : "#ffffff");
    if (save) {
      try {
        localStorage.setItem(STORAGE_KEY, tema);
      } catch {}
    }
  };

  const initialTheme = getTheme();
  applyTheme(initialTheme, false);

  const preloadAltLogo = () => {
    const altEl = document.querySelector(initialTheme === "dark" ? ".logo-light" : ".logo-dark");
    if (altEl && altEl.getAttribute("src")) {
      const img = new Image();
      img.src = altEl.getAttribute("src");
      if (typeof img.decode === "function") img.decode().catch(() => {});
    }
  };
  if ("requestIdleCallback" in window) {
    window.requestIdleCallback(preloadAltLogo, { timeout: 1500 });
  } else {
    setTimeout(preloadAltLogo, 300);
  }

  toggle.addEventListener("click", () => {
    const next = getTheme() === "dark" ? "light" : "dark";
    root.classList.add("theme-switching");
    applyTheme(next, true);
    void root.offsetWidth;
    requestAnimationFrame(() => {
      root.classList.remove("theme-switching");
    });
  });
}

function cambiarVista(vista) {
  document.getElementById("auth-section").classList.toggle("is-hidden", vista !== "auth");
  document.getElementById("client-dashboard").classList.toggle("is-hidden", vista !== "cliente");
  document.getElementById("admin-dashboard").classList.toggle("is-hidden", vista !== "admin");
}

/* =========================================================================
   Renderizado de Listas (Cliente y Admin)
   ========================================================================= */
function renderInstalacionesCliente(lista) {
  const container = document.getElementById("client-installations-list");
  document.getElementById("client-inst-count").textContent = String(lista.length);

  if (!lista.length) {
    container.innerHTML =
      '<p class="portal-empty">Aún no tienes instalaciones registradas con tu correo. Si ya eres cliente, avísanos por WhatsApp para vincular tu sistema.</p>';
    return;
  }

  container.innerHTML = lista
    .map(
      (item) => `
      <article class="portal-item-card">
        <div class="portal-item-top">
          <strong>${escapeHtml(item.equipos_resumen)}</strong>
          <span class="status-pill status-${escapeHtml(item.estado)}">${escapeHtml(item.estado.replace("_", " "))}</span>
        </div>
        <p class="portal-item-meta">${escapeHtml(item.modalidad)} · ${escapeHtml(item.direccion_zona)}</p>
        ${item.seriales ? `<p class="portal-item-detail"><strong>Seriales:</strong> ${escapeHtml(item.seriales)}</p>` : ""}
        <div class="portal-item-dates">
          <span>Instalado: <strong>${formatoFecha(item.fecha_instalacion)}</strong></span>
          <span>Garantía: <strong>${formatoFecha(item.garantia_hasta)}</strong></span>
          <span>Próx. Mant.: <strong>${formatoFecha(item.proximo_mantenimiento)}</strong></span>
        </div>
      </article>
    `
    )
    .join("");
}

function renderCotizacionesCliente(lista) {
  const container = document.getElementById("client-quotes-list");
  document.getElementById("client-quotes-count").textContent = String(lista.length);

  if (!lista.length) {
    container.innerHTML =
      '<p class="portal-empty">Todavía no tienes cotizaciones guardadas. Usa el cotizador mientras estés conectado y aparecerán aquí automáticamente.</p>';
    return;
  }

  container.innerHTML = lista
    .map((q) => {
      const sufijo = q.modalidad.toLowerCase().includes("alquiler") ? " / mes" : "";
      return `
      <article class="portal-item-card">
        <div class="portal-item-top">
          <strong>${escapeHtml(q.camaras)} cámaras (${escapeHtml(q.tecnologia)}) · $${q.rango_min}–$${q.rango_max} USD${sufijo}</strong>
          <span class="status-pill status-${escapeHtml(q.estado)}">${escapeHtml(q.estado)}</span>
        </div>
        <p class="portal-item-meta">${escapeHtml(q.modalidad)} · ${escapeHtml(q.inmueble)} · ${escapeHtml(q.zona)}</p>
        <p class="portal-item-detail">${escapeHtml(q.grabador)} · Disco ${escapeHtml(q.disco_tb)} TB · ${escapeHtml(q.extras)} · ${formatoFecha(q.created_at)}</p>
      </article>
    `;
    })
    .join("");
}

function renderTicketsCliente(lista) {
  const container = document.getElementById("client-tickets-list");
  if (!lista.length) {
    container.innerHTML = '<p class="portal-empty">No tienes solicitudes de soporte abiertas.</p>';
    return;
  }
  container.innerHTML = lista
    .map(
      (t) => `
      <article class="portal-item-card">
        <div class="portal-item-top">
          <strong>${escapeHtml(t.asunto)}</strong>
          <span class="status-pill status-${escapeHtml(t.estado)}">${escapeHtml(t.estado.replace("_", " "))}</span>
        </div>
        <p class="portal-item-detail">${escapeHtml(t.descripcion)}</p>
        <p class="portal-item-meta">${formatoFecha(t.created_at)}</p>
      </article>
    `
    )
    .join("");
}

function construirLinkWaAdmin(telefono, mensaje) {
  const waText = encodeURIComponent(mensaje);
  const telLimpio = (telefono || "").replace(/\D/g, "");
  if (telLimpio) {
    const num = telLimpio.startsWith("58") ? telLimpio : "58" + telLimpio.replace(/^0/, "");
    return `https://wa.me/${num}?text=${waText}`;
  }
  return `https://wa.me/584141184141?text=${waText}`;
}

const WA_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><path d="M16.04 2.67c-7.35 0-13.33 5.98-13.33 13.33 0 2.35.61 4.65 1.78 6.67L2.6 29.53l7.03-1.84a13.28 13.28 0 0 0 6.41 1.64h.01c7.35 0 13.33-5.98 13.33-13.33 0-3.56-1.39-6.91-3.91-9.43a13.26 13.26 0 0 0-9.43-3.9zm0 24.41h-.01a11.04 11.04 0 0 1-5.63-1.54l-.4-.24-4.17 1.09 1.11-4.07-.26-.42a11.03 11.03 0 0 1-1.7-5.9c0-6.11 4.97-11.08 11.09-11.08 2.96 0 5.74 1.15 7.83 3.25a11.02 11.02 0 0 1 3.25 7.83c0 6.11-4.97 11.08-11.11 11.08zm6.08-8.3c-.33-.17-1.97-.97-2.28-1.08-.31-.11-.53-.17-.75.17-.22.33-.86 1.08-1.06 1.3-.19.22-.39.25-.72.08-.33-.17-1.41-.52-2.68-1.65-.99-.88-1.66-1.97-1.85-2.3-.19-.33-.02-.51.15-.68.15-.15.33-.39.5-.58.17-.19.22-.33.33-.56.11-.22.06-.42-.03-.58-.08-.17-.75-1.81-1.03-2.47-.27-.65-.55-.56-.75-.57h-.64c-.22 0-.58.08-.89.42-.31.33-1.17 1.14-1.17 2.78 0 1.64 1.19 3.22 1.36 3.45.17.22 2.35 3.59 5.69 5.03.8.34 1.42.55 1.9.7.8.25 1.53.22 2.11.13.64-.1 1.97-.81 2.25-1.58.28-.78.28-1.45.19-1.58-.08-.14-.31-.22-.64-.39z"/></svg>';

function obtenerDiasMantenimiento(inst, hoyMs) {
  if (!inst || !inst.proximo_mantenimiento) return null;
  const mantMs = new Date(`${inst.proximo_mantenimiento}T12:00:00`).getTime();
  if (Number.isNaN(mantMs)) return null;
  return Math.ceil((mantMs - hoyMs) / 86400000);
}

function renderAdminDashboard(quotes, installations, tickets) {
  portalState.adminCache = { quotes, installations, tickets };
  const query = (portalState.adminQuery || "").trim().toLowerCase();

  // KPIs globales (siempre sobre el total real)
  const pendingQuotes = quotes.filter((q) => q.estado === "pendiente").length;
  const activeInst = installations.filter((i) => i.estado === "activa").length;
  const openTickets = tickets.filter((t) => t.estado !== "resuelta").length;

  const hoy = Date.now();
  let overdueCount = 0;
  let soonCount = 0;
  installations.forEach((inst) => {
    const diffDays = obtenerDiasMantenimiento(inst, hoy);
    if (diffDays === null) return;
    if (diffDays < 0) overdueCount += 1;
    else if (diffDays <= 30) soonCount += 1;
  });
  const totalMaintAlerts = overdueCount + soonCount;
  if (totalMaintAlerts === 0 && portalState.adminMaintOnly) {
    portalState.adminMaintOnly = false;
  }

  document.getElementById("kpi-pending-quotes").textContent = String(pendingQuotes);
  document.getElementById("kpi-active-inst").textContent = String(activeInst);
  document.getElementById("kpi-upcoming-maint").textContent = String(totalMaintAlerts);
  document.getElementById("kpi-open-tickets").textContent = String(openTickets);

  const tabCountQ = document.getElementById("tab-count-quotes");
  const tabCountI = document.getElementById("tab-count-inst");
  const tabCountT = document.getElementById("tab-count-tickets");
  if (tabCountQ) tabCountQ.textContent = String(quotes.length);
  if (tabCountI) tabCountI.textContent = String(installations.length);
  if (tabCountT) tabCountT.textContent = String(tickets.length);

  const coincide = (...campos) =>
    !query || campos.some((c) => String(c || "").toLowerCase().includes(query));

  const searchedQuotes = quotes.filter((q) =>
    coincide(
      q.cliente_nombre,
      q.cliente_telefono,
      q.zona,
      q.modalidad,
      q.tecnologia,
      q.estado,
      q.estado === "contactado" ? "en seguimiento" : "",
      q.extras
    )
  );

  const activeQuoteFilter = portalState.adminQuoteFilter || "todas";
  const quoteCounts = {
    todas: searchedQuotes.length,
    pendiente: searchedQuotes.filter((q) => q.estado === "pendiente").length,
    contactado: searchedQuotes.filter((q) => q.estado === "contactado").length,
    cerrado: searchedQuotes.filter((q) => q.estado === "cerrado").length,
    descartado: searchedQuotes.filter((q) => q.estado === "descartado").length,
  };
  const filteredQuotes =
    activeQuoteFilter === "todas"
      ? searchedQuotes
      : searchedQuotes.filter((q) => q.estado === activeQuoteFilter);

  const searchedInst = installations.filter((inst) =>
    coincide(inst.cliente_nombre, inst.cliente_telefono, inst.direccion_zona, inst.modalidad, inst.equipos_resumen, inst.seriales, inst.client_email)
  );
  const filteredInst = (
    portalState.adminMaintOnly && totalMaintAlerts > 0
      ? searchedInst.filter((inst) => {
          const diffDays = obtenerDiasMantenimiento(inst, hoy);
          return diffDays !== null && diffDays <= 30;
        })
      : searchedInst.slice()
  ).sort((a, b) => {
    const dA = obtenerDiasMantenimiento(a, hoy);
    const dB = obtenerDiasMantenimiento(b, hoy);
    const alertA = dA !== null && dA <= 30;
    const alertB = dB !== null && dB <= 30;
    if (alertA && alertB) return dA - dB;
    if (alertA) return -1;
    if (alertB) return 1;
    return 0;
  });

  const filteredTickets = tickets.filter((t) =>
    coincide(t.asunto, t.descripcion, t.cliente_nombre, t.cliente_telefono, t.estado)
  );

  // Cotizaciones Admin
  document.getElementById("admin-quotes-count").textContent = String(filteredQuotes.length);
  const qContainer = document.getElementById("admin-quotes-list");
  const quoteFilterDefs = [
    { key: "todas", label: "Todas", count: quoteCounts.todas },
    { key: "pendiente", label: "Pendientes", count: quoteCounts.pendiente },
    { key: "contactado", label: "En seguimiento", count: quoteCounts.contactado },
    { key: "cerrado", label: "Cerradas", count: quoteCounts.cerrado },
  ];
  if (quoteCounts.descartado > 0 || activeQuoteFilter === "descartado") {
    quoteFilterDefs.push({ key: "descartado", label: "Descartadas", count: quoteCounts.descartado });
  }
  const filterPillsHtml = `
    <div class="admin-filter-pills" role="group" aria-label="Filtrar cotizaciones por estado">
      ${quoteFilterDefs
        .map(
          (f) => `
        <button type="button" class="admin-filter-pill${activeQuoteFilter === f.key ? " is-active" : ""}" data-quote-filter="${f.key}" aria-pressed="${activeQuoteFilter === f.key}">
          <span>${f.label}</span>
          <span class="admin-filter-count">${f.count}</span>
        </button>`
        )
        .join("")}
    </div>
  `;

  if (!filteredQuotes.length) {
    const emptyQuoteMsg = query
      ? "Ninguna cotización coincide con tu búsqueda."
      : activeQuoteFilter !== "todas"
        ? "No hay cotizaciones en este estado."
        : "No hay cotizaciones registradas todavía.";
    qContainer.innerHTML = `${filterPillsHtml}<p class="portal-empty">${emptyQuoteMsg}</p>`;
  } else {
    const quotesCardsHtml = filteredQuotes
      .map((q) => {
        const sufijo = (q.modalidad || "").toLowerCase().includes("alquiler") ? " / mes" : "";
        const waHref = construirLinkWaAdmin(
          q.cliente_telefono,
          `Hola${q.cliente_nombre ? ` ${q.cliente_nombre}` : ""}, te escribimos de Servicio Integral PV C.A. por tu cotización web de ${q.camaras} cámaras (${q.modalidad}) en ${q.zona}. ¿Deseas coordinar la inspección técnica?`
        );
        return `
        <article class="portal-item-card admin-item-card">
          <div class="portal-item-top">
            <div class="admin-item-heading">
              <div class="admin-title-row">
                <strong>${escapeHtml(q.cliente_nombre || "Visitante web")}</strong>
                <span class="price-chip">$${escapeHtml(q.rango_min)}–$${escapeHtml(q.rango_max)} USD${sufijo}</span>
              </div>
              <p class="portal-item-meta">${escapeHtml(q.modalidad)} · ${escapeHtml(q.camaras)} cámaras (${escapeHtml(q.tecnologia)}) · ${escapeHtml(q.zona)}</p>
            </div>
            <select class="status-select status-select-${escapeHtml(q.estado)}" data-quote-id="${q.id}" aria-label="Estado de cotización">
              <option value="pendiente" ${q.estado === "pendiente" ? "selected" : ""}>Pendiente</option>
              <option value="contactado" ${q.estado === "contactado" ? "selected" : ""}>En seguimiento</option>
              <option value="cerrado" ${q.estado === "cerrado" ? "selected" : ""}>Cerrado</option>
              <option value="descartado" ${q.estado === "descartado" ? "selected" : ""}>Descartado</option>
            </select>
          </div>
          <div class="admin-spec-chips">
            <span class="spec-chip">${escapeHtml(q.grabador)}</span>
            <span class="spec-chip">Disco ${escapeHtml(q.disco_tb)} TB</span>
            ${q.extras && q.extras !== "Ninguno" ? `<span class="spec-chip">${escapeHtml(q.extras)}</span>` : ""}
            <span class="spec-chip spec-chip-muted">${formatoFecha(q.created_at)}</span>
          </div>
          <div class="portal-item-actions">
            <a href="${waHref}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-sm btn-pill admin-wa-btn">
              ${WA_ICON_SVG}
              <span>Seguimiento por WhatsApp</span>
            </a>
          </div>
        </article>
      `;
      })
      .join("");

    qContainer.innerHTML = `${filterPillsHtml}${quotesCardsHtml}`;

    qContainer.querySelectorAll("[data-quote-id]").forEach((sel) => {
      sel.addEventListener("change", async () => {
        const id = Number(sel.dataset.quoteId);
        const nuevoEstado = sel.value;
        if (portalState.demoMode === "admin") {
          const target = portalState.demoQuotes.find((x) => x.id === id);
          if (target) target.estado = nuevoEstado;
          renderAdminDashboard(portalState.demoQuotes, portalState.demoInstallations, portalState.demoTickets);
          return;
        }
        const sb = getSupabaseClient();
        if (sb) {
          await sb.from("cotizaciones").update({ estado: nuevoEstado }).eq("id", id);
          cargarDatosAdmin();
        }
      });
    });
  }

  qContainer.querySelectorAll("[data-quote-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      portalState.adminQuoteFilter = btn.dataset.quoteFilter || "todas";
      renderAdminDashboard(quotes, installations, tickets);
    });
  });

  // Instalaciones Admin
  const instCountEl = document.getElementById("admin-inst-count");
  if (instCountEl) instCountEl.textContent = String(filteredInst.length);
  const iContainer = document.getElementById("admin-installations-list");

  let maintBannerHtml = "";
  if (totalMaintAlerts > 0) {
    const partes = [];
    if (overdueCount > 0) {
      partes.push(
        `<span class="admin-maint-stat is-overdue">${overdueCount} ${overdueCount === 1 ? "vencido" : "vencidos"}</span>`
      );
    }
    if (soonCount > 0) {
      partes.push(
        `<span class="admin-maint-stat is-soon">${soonCount} ${soonCount === 1 ? "próximo este mes" : "próximos este mes"}</span>`
      );
    }
    maintBannerHtml = `
      <div class="admin-maint-banner ${overdueCount > 0 ? "is-overdue" : "is-soon"}" role="status">
        <div class="admin-maint-banner-info">
          <span class="admin-maint-banner-title">Alertas de mantenimiento:</span>
          <div class="admin-maint-banner-stats">${partes.join("")}</div>
        </div>
        <button type="button" class="admin-maint-toggle${portalState.adminMaintOnly ? " is-active" : ""}" data-toggle-maint-only aria-pressed="${portalState.adminMaintOnly}">
          ${portalState.adminMaintOnly ? "Mostrar todas" : `Ver solo alertas (${totalMaintAlerts})`}
        </button>
      </div>
    `;
  }

  if (!filteredInst.length) {
    const emptyInstMsg = query
      ? "Ninguna instalación coincide con tu búsqueda."
      : portalState.adminMaintOnly
        ? "No hay instalaciones con alertas de mantenimiento."
        : "Aún no hay instalaciones registradas.";
    iContainer.innerHTML = `${maintBannerHtml}<p class="portal-empty">${emptyInstMsg}</p>`;
  } else {
    const instCardsHtml = filteredInst
      .map((inst) => {
        let maintAlertHtml = "";
        const diffDays = obtenerDiasMantenimiento(inst, hoy);
        if (diffDays !== null) {
          if (diffDays < 0) {
            maintAlertHtml = `<span class="maint-badge maint-overdue">Mantenimiento vencido (${Math.abs(diffDays)}d)</span>`;
          } else if (diffDays <= 30) {
            maintAlertHtml = `<span class="maint-badge maint-soon">Mant. en ${diffDays === 0 ? "hoy" : `${diffDays} días`}</span>`;
          }
        }
        const waMantHref = construirLinkWaAdmin(
          inst.cliente_telefono,
          `Hola ${inst.cliente_nombre}, te escribimos de Servicio Integral PV C.A. para recordarte el mantenimiento preventivo de tu sistema (${inst.equipos_resumen}) en ${inst.direccion_zona}. ¿Qué día te viene mejor para coordinar la visita?`
        );
        return `
        <article class="portal-item-card admin-item-card">
          <div class="portal-item-top">
            <div class="admin-item-heading">
              <div class="admin-title-row">
                <strong>${escapeHtml(inst.cliente_nombre)}</strong>
                ${maintAlertHtml}
              </div>
              <p class="portal-item-meta">${escapeHtml(inst.modalidad)} · ${escapeHtml(inst.direccion_zona)} ${inst.cliente_telefono ? `· ${escapeHtml(inst.cliente_telefono)}` : ""}</p>
            </div>
            <span class="status-pill status-${escapeHtml(inst.estado)}">${escapeHtml(inst.estado.replace("_", " "))}</span>
          </div>
          <p class="portal-item-detail"><strong>Equipos:</strong> ${escapeHtml(inst.equipos_resumen)}</p>
          ${inst.seriales ? `<p class="portal-item-detail"><strong>Seriales:</strong> ${escapeHtml(inst.seriales)}</p>` : ""}
          <div class="portal-item-dates">
            <span class="date-chip">Instalado: <strong>${formatoFecha(inst.fecha_instalacion)}</strong></span>
            <span class="date-chip">Garantía: <strong>${formatoFecha(inst.garantia_hasta)}</strong></span>
            <span class="date-chip">Próx. Mant.: <strong>${formatoFecha(inst.proximo_mantenimiento)}</strong></span>
          </div>
          ${
            inst.cliente_telefono
              ? `<div class="portal-item-actions">
                  <a href="${waMantHref}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-sm btn-pill admin-wa-btn">
                    ${WA_ICON_SVG}
                    <span>Recordar mantenimiento</span>
                  </a>
                </div>`
              : ""
          }
        </article>
      `;
      })
      .join("");

    iContainer.innerHTML = `${maintBannerHtml}${instCardsHtml}`;
  }

  const maintToggleBtn = iContainer.querySelector("[data-toggle-maint-only]");
  if (maintToggleBtn) {
    maintToggleBtn.addEventListener("click", () => {
      portalState.adminMaintOnly = !portalState.adminMaintOnly;
      renderAdminDashboard(quotes, installations, tickets);
    });
  }

  // Tickets Admin
  document.getElementById("admin-tickets-count").textContent = String(filteredTickets.length);
  const tContainer = document.getElementById("admin-tickets-list");
  if (!filteredTickets.length) {
    tContainer.innerHTML = `<p class="portal-empty">${
      query ? "Ningún ticket coincide con tu búsqueda." : "No hay solicitudes de soporte registradas."
    }</p>`;
  } else {
    tContainer.innerHTML = filteredTickets
      .map((t) => {
        const waTicketHref = construirLinkWaAdmin(
          t.cliente_telefono,
          `Hola ${t.cliente_nombre || ""}, te escribimos de soporte técnico de Servicio Integral PV C.A. en respuesta a tu solicitud: "${t.asunto}".`
        );
        return `
        <article class="portal-item-card admin-item-card">
          <div class="portal-item-top">
            <div class="admin-item-heading">
              <strong>${escapeHtml(t.asunto)}</strong>
              <p class="portal-item-meta">${escapeHtml(t.cliente_nombre || "Cliente")} ${t.cliente_telefono ? `· ${escapeHtml(t.cliente_telefono)}` : ""} · ${formatoFecha(t.created_at)}</p>
            </div>
            <select class="status-select status-select-${escapeHtml(t.estado)}" data-ticket-id="${t.id}" aria-label="Estado del ticket">
              <option value="abierta" ${t.estado === "abierta" ? "selected" : ""}>Abierta</option>
              <option value="en_proceso" ${t.estado === "en_proceso" ? "selected" : ""}>En proceso</option>
              <option value="resuelta" ${t.estado === "resuelta" ? "selected" : ""}>Resuelta</option>
            </select>
          </div>
          <p class="portal-item-detail">${escapeHtml(t.descripcion)}</p>
          ${
            t.cliente_telefono
              ? `<div class="portal-item-actions">
                  <a href="${waTicketHref}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-sm btn-pill admin-wa-btn">
                    ${WA_ICON_SVG}
                    <span>Responder por WhatsApp</span>
                  </a>
                </div>`
              : ""
          }
        </article>
      `;
      })
      .join("");

    tContainer.querySelectorAll("[data-ticket-id]").forEach((sel) => {
      sel.addEventListener("change", async () => {
        const id = Number(sel.dataset.ticketId);
        const nuevoEstado = sel.value;
        if (portalState.demoMode === "admin") {
          const target = portalState.demoTickets.find((x) => x.id === id);
          if (target) target.estado = nuevoEstado;
          renderAdminDashboard(portalState.demoQuotes, portalState.demoInstallations, portalState.demoTickets);
          return;
        }
        const sb = getSupabaseClient();
        if (sb) {
          await sb.from("solicitudes_soporte").update({ estado: nuevoEstado }).eq("id", id);
          cargarDatosAdmin();
        }
      });
    });
  }
}

/* =========================================================================
   Carga de Datos Reales desde Supabase
   ========================================================================= */
async function cargarDatosCliente() {
  const sb = getSupabaseClient();
  if (!sb || !portalState.user) return;

  const [{ data: inst }, { data: quotes }, { data: tickets }] = await Promise.all([
    sb.from("instalaciones").select("*").order("created_at", { ascending: false }),
    sb.from("cotizaciones").select("*").eq("user_id", portalState.user.id).order("created_at", { ascending: false }),
    sb.from("solicitudes_soporte").select("*").eq("user_id", portalState.user.id).order("created_at", { ascending: false }),
  ]);

  renderInstalacionesCliente(inst || []);
  renderCotizacionesCliente(quotes || []);
  renderTicketsCliente(tickets || []);
}

async function cargarDatosAdmin() {
  const sb = getSupabaseClient();
  if (!sb) return;

  const [{ data: quotes }, { data: inst }, { data: tickets }] = await Promise.all([
    sb.from("cotizaciones").select("*").order("created_at", { ascending: false }).limit(100),
    sb.from("instalaciones").select("*").order("created_at", { ascending: false }).limit(100),
    sb.from("solicitudes_soporte").select("*").order("created_at", { ascending: false }).limit(100),
  ]);

  renderAdminDashboard(quotes || [], inst || [], tickets || []);
}

async function cargarSesionActual() {
  const sb = getSupabaseClient();
  if (!sb) {
    document.getElementById("setup-notice").classList.remove("is-hidden");
    cambiarVista("auth");
    return;
  }

  const { data } = await sb.auth.getSession();
  const session = data?.session;
  if (!session) {
    portalState.user = null;
    portalState.profile = null;
    cambiarVista("auth");
    return;
  }

  portalState.user = session.user;
  const { data: profile } = await sb
    .from("profiles")
    .select("*")
    .eq("id", session.user.id)
    .single();

  portalState.profile = profile || {
    full_name: session.user.email,
    email: session.user.email,
    role: "cliente",
  };

  if (portalState.profile.role === "admin") {
    document.getElementById("admin-welcome").textContent = `Hola, ${portalState.profile.full_name || "Administrador"}`;
    document.getElementById("admin-meta").textContent = `${portalState.profile.email || session.user.email} · Acceso total`;
    cambiarVista("admin");
    await cargarDatosAdmin();
  } else {
    document.getElementById("client-welcome").textContent = `Hola, ${portalState.profile.full_name || "Cliente"}`;
    document.getElementById("client-meta").textContent = `${portalState.profile.email || session.user.email} ${portalState.profile.phone ? `· ${portalState.profile.phone}` : ""}`;
    cambiarVista("cliente");
    await cargarDatosCliente();
  }
}

/* =========================================================================
   Eventos de Interfaz (Login, Registro, Demo, Formularios)
   ========================================================================= */
function inicializarPortal() {
  inicializarTemaPortal();

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  // Botones ojito (mostrar / ocultar contraseña)
  document.querySelectorAll("[data-toggle-password]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = document.getElementById(btn.dataset.togglePassword);
      if (!input) return;
      const mostrar = input.type === "password";
      input.type = mostrar ? "text" : "password";
      btn.classList.toggle("is-visible", mostrar);
      btn.setAttribute("aria-pressed", String(mostrar));
      btn.setAttribute("aria-label", mostrar ? "Ocultar contraseña" : "Mostrar contraseña");
      btn.setAttribute("title", mostrar ? "Ocultar contraseña" : "Mostrar contraseña");
    });
  });

  const tabLogin = document.getElementById("tab-login");
  const tabRegister = document.getElementById("tab-register");
  const loginForm = document.getElementById("login-form");
  const registerForm = document.getElementById("register-form");
  const authMessage = document.getElementById("auth-message");

  // Fecha por defecto en formulario de instalación
  const fechaInput = document.getElementById("inst-fecha");
  if (fechaInput) fechaInput.valueAsDate = new Date();

  // Tabs Login / Registro
  tabLogin.addEventListener("click", () => {
    tabLogin.classList.add("is-active");
    tabRegister.classList.remove("is-active");
    tabLogin.setAttribute("aria-selected", "true");
    tabRegister.setAttribute("aria-selected", "false");
    loginForm.classList.remove("is-hidden");
    registerForm.classList.add("is-hidden");
    ocultarAlerta(authMessage);
  });

  tabRegister.addEventListener("click", () => {
    tabRegister.classList.add("is-active");
    tabLogin.classList.remove("is-active");
    tabRegister.setAttribute("aria-selected", "true");
    tabLogin.setAttribute("aria-selected", "false");
    registerForm.classList.remove("is-hidden");
    loginForm.classList.add("is-hidden");
    ocultarAlerta(authMessage);
  });

  // Botones Demo (cuando Supabase no está configurado aún)
  document.getElementById("btn-demo-client").addEventListener("click", () => {
    portalState.demoMode = "cliente";
    document.getElementById("client-welcome").textContent = "Hola, Carlos Mendoza (Demo)";
    document.getElementById("client-meta").textContent = "cliente@demo.com · 0414-555-1020";
    cambiarVista("cliente");
    renderInstalacionesCliente(portalState.demoInstallations);
    renderCotizacionesCliente([portalState.demoQuotes[0]]);
    renderTicketsCliente(portalState.demoTickets);
  });

  document.getElementById("btn-demo-admin").addEventListener("click", () => {
    portalState.demoMode = "admin";
    document.getElementById("admin-welcome").textContent = "Hola, Pedro Villarroel (Demo Admin)";
    document.getElementById("admin-meta").textContent = "Vista previa del panel administrativo";
    cambiarVista("admin");
    renderAdminDashboard(portalState.demoQuotes, portalState.demoInstallations, portalState.demoTickets);
  });

  // Login real
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const sb = getSupabaseClient();
    if (!sb) {
      mostrarAlerta(
        authMessage,
        "Aún falta pegar tus claves de Supabase en js/supabase-config.js. Puedes usar los botones de Demo arriba para ver cómo funciona.",
        "info"
      );
      return;
    }

    const email = document.getElementById("login-email").value.trim();
    const password = document.getElementById("login-password").value;
    ocultarAlerta(authMessage);

    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) {
      mostrarAlerta(authMessage, "Correo o contraseña incorrectos. Verifica tus datos e intenta de nuevo.", "error");
      return;
    }
    await cargarSesionActual();
  });

  // Registro real
  registerForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const sb = getSupabaseClient();
    if (!sb) {
      mostrarAlerta(
        authMessage,
        "Aún falta pegar tus claves de Supabase en js/supabase-config.js. Usa los botones de Demo arriba para probar las vistas.",
        "info"
      );
      return;
    }

    const full_name = document.getElementById("reg-name").value.trim();
    const phone = document.getElementById("reg-phone").value.trim();
    const email = document.getElementById("reg-email").value.trim();
    const password = document.getElementById("reg-password").value;
    ocultarAlerta(authMessage);

    const { data, error } = await sb.auth.signUp({
      email,
      password,
      options: { data: { full_name, phone } },
    });

    if (error) {
      mostrarAlerta(authMessage, `No se pudo crear la cuenta: ${error.message}`, "error");
      return;
    }

    if (data?.session) {
      await cargarSesionActual();
    } else {
      mostrarAlerta(
        authMessage,
        "¡Cuenta creada! Revisa tu correo electrónico para confirmar tu registro y luego inicia sesión.",
        "success"
      );
      registerForm.reset();
    }
  });

  // Recuperar contraseña
  document.getElementById("btn-forgot-password").addEventListener("click", async () => {
    const sb = getSupabaseClient();
    const email = document.getElementById("login-email").value.trim();
    if (!sb) {
      mostrarAlerta(authMessage, "Conecta primero Supabase en js/supabase-config.js.", "info");
      return;
    }
    if (!email) {
      mostrarAlerta(authMessage, "Escribe primero tu correo electrónico arriba y vuelve a presionar este botón.", "info");
      return;
    }
    const { error } = await sb.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.href,
    });
    if (error) {
      mostrarAlerta(authMessage, `Error al enviar el enlace: ${error.message}`, "error");
    } else {
      mostrarAlerta(authMessage, "Listo. Te enviamos un enlace de recuperación a tu correo.", "success");
    }
  });

  // Cerrar sesión (cliente y admin)
  const cerrarSesion = async () => {
    if (portalState.demoMode) {
      portalState.demoMode = null;
      cambiarVista("auth");
      return;
    }
    const sb = getSupabaseClient();
    if (sb) await sb.auth.signOut();
    portalState.user = null;
    portalState.profile = null;
    cambiarVista("auth");
  };
  document.getElementById("btn-logout-client").addEventListener("click", cerrarSesion);
  document.getElementById("btn-logout-admin").addEventListener("click", cerrarSesion);

  // Enviar solicitud de soporte (Cliente)
  document.getElementById("support-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const asunto = document.getElementById("support-subject").value.trim();
    const descripcion = document.getElementById("support-desc").value.trim();
    const fb = document.getElementById("support-feedback");

    if (portalState.demoMode === "cliente") {
      portalState.demoTickets.unshift({
        id: Date.now(),
        cliente_nombre: "Carlos Mendoza",
        cliente_telefono: "0414-555-1020",
        asunto,
        descripcion,
        estado: "abierta",
        created_at: new Date().toISOString(),
      });
      renderTicketsCliente(portalState.demoTickets);
      e.target.reset();
      mostrarAlerta(fb, "Solicitud registrada (modo demo).", "success");
      return;
    }

    const sb = getSupabaseClient();
    if (!sb || !portalState.user) return;
    const { error } = await sb.from("solicitudes_soporte").insert({
      user_id: portalState.user.id,
      cliente_nombre: portalState.profile?.full_name || "",
      cliente_telefono: portalState.profile?.phone || "",
      asunto,
      descripcion,
    });
    if (error) {
      mostrarAlerta(fb, `Error al enviar: ${error.message}`, "error");
      return;
    }
    e.target.reset();
    mostrarAlerta(fb, "¡Solicitud enviada! Nuestro equipo técnico se comunicará contigo pronto.", "success");
    await cargarDatosCliente();
  });

  // Tabs del Panel Admin
  document.querySelectorAll("[data-admin-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.dataset.adminTab;
      document.querySelectorAll("[data-admin-tab]").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      ["cotizaciones", "instalaciones", "soporte"].forEach((panel) => {
        document
          .getElementById(`admin-panel-${panel}`)
          .classList.toggle("is-hidden", panel !== tab);
      });
    });
  });

  // Buscador instantáneo del Panel Admin
  const adminSearch = document.getElementById("admin-search-input");
  if (adminSearch) {
    adminSearch.addEventListener("input", () => {
      portalState.adminQuery = adminSearch.value;
      if (portalState.adminCache) {
        const { quotes, installations, tickets } = portalState.adminCache;
        renderAdminDashboard(quotes, installations, tickets);
      }
    });
  }

  document.getElementById("btn-admin-refresh").addEventListener("click", () => {
    if (portalState.demoMode === "admin") {
      renderAdminDashboard(portalState.demoQuotes, portalState.demoInstallations, portalState.demoTickets);
    } else {
      cargarDatosAdmin();
    }
  });

  // Registrar instalación (Admin)
  document.getElementById("admin-inst-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fb = document.getElementById("admin-inst-feedback");
    const payload = {
      cliente_nombre: document.getElementById("inst-nombre").value.trim(),
      cliente_telefono: document.getElementById("inst-telefono").value.trim(),
      client_email: document.getElementById("inst-email").value.trim(),
      direccion_zona: document.getElementById("inst-zona").value.trim(),
      modalidad: document.getElementById("inst-modalidad").value,
      equipos_resumen: document.getElementById("inst-equipos").value.trim(),
      seriales: document.getElementById("inst-seriales").value.trim(),
      fecha_instalacion: document.getElementById("inst-fecha").value,
      garantia_hasta: document.getElementById("inst-garantia").value || null,
      proximo_mantenimiento: document.getElementById("inst-mantenimiento").value || null,
      estado: "activa",
    };

    if (portalState.demoMode === "admin") {
      portalState.demoInstallations.unshift({ id: Date.now(), ...payload });
      renderAdminDashboard(portalState.demoQuotes, portalState.demoInstallations, portalState.demoTickets);
      e.target.reset();
      if (fechaInput) fechaInput.valueAsDate = new Date();
      mostrarAlerta(fb, "Instalación agregada (modo demo).", "success");
      return;
    }

    const sb = getSupabaseClient();
    if (!sb) return;
    const { error } = await sb.from("instalaciones").insert(payload);
    if (error) {
      mostrarAlerta(fb, `Error al guardar: ${error.message}`, "error");
      return;
    }
    e.target.reset();
    if (fechaInput) fechaInput.valueAsDate = new Date();
    mostrarAlerta(fb, "¡Instalación registrada correctamente!", "success");
    await cargarDatosAdmin();
  });

  cargarSesionActual();
}

document.addEventListener("DOMContentLoaded", inicializarPortal);
