/**
 * Servicio Integral PV C.A. — Lógica de Autenticación, Portal de Cliente y Panel Admin
 * Funciona con Supabase (Auth + PostgreSQL + RLS) e incluye Modo Demo mientras se configuran las claves.
 */

const portalState = {
  demoMode: null, // null | "cliente" | "admin"
  user: null,
  profile: null,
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
    if (save) {
      try {
        localStorage.setItem(STORAGE_KEY, tema);
      } catch {}
    }
  };

  applyTheme(getTheme(), false);
  toggle.addEventListener("click", () => {
    applyTheme(getTheme() === "dark" ? "light" : "dark", true);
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

function renderAdminDashboard(quotes, installations, tickets) {
  // KPIs
  const pendingQuotes = quotes.filter((q) => q.estado === "pendiente").length;
  const activeInst = installations.filter((i) => i.estado === "activa").length;
  const openTickets = tickets.filter((t) => t.estado !== "resuelta").length;

  const hoy = Date.now();
  const en30Dias = hoy + 30 * 86400000;
  const upcomingMaint = installations.filter((i) => {
    if (!i.proximo_mantenimiento) return false;
    const t = new Date(`${i.proximo_mantenimiento}T12:00:00`).getTime();
    return t >= hoy - 86400000 && t <= en30Dias;
  }).length;

  document.getElementById("kpi-pending-quotes").textContent = String(pendingQuotes);
  document.getElementById("kpi-active-inst").textContent = String(activeInst);
  document.getElementById("kpi-upcoming-maint").textContent = String(upcomingMaint);
  document.getElementById("kpi-open-tickets").textContent = String(openTickets);

  // Cotizaciones Admin
  document.getElementById("admin-quotes-count").textContent = String(quotes.length);
  const qContainer = document.getElementById("admin-quotes-list");
  if (!quotes.length) {
    qContainer.innerHTML = '<p class="portal-empty">No hay cotizaciones registradas todavía.</p>';
  } else {
    qContainer.innerHTML = quotes
      .map((q) => {
        const sufijo = q.modalidad.toLowerCase().includes("alquiler") ? " / mes" : "";
        const waText = encodeURIComponent(
          `Hola${q.cliente_nombre ? ` ${q.cliente_nombre}` : ""}, te escribimos de Servicio Integral PV C.A. por tu cotización web de ${q.camaras} cámaras (${q.modalidad}) en ${q.zona}. ¿Deseas coordinar la inspección técnica?`
        );
        const telLimpio = (q.cliente_telefono || "").replace(/\D/g, "");
        const waHref = telLimpio
          ? `https://wa.me/${telLimpio.startsWith("58") ? telLimpio : "58" + telLimpio.replace(/^0/, "")}?text=${waText}`
          : `https://wa.me/584141184141?text=${waText}`;
        return `
        <article class="portal-item-card">
          <div class="portal-item-top">
            <div>
              <strong>${escapeHtml(q.cliente_nombre || "Visitante web")} — $${q.rango_min}–$${q.rango_max} USD${sufijo}</strong>
              <p class="portal-item-meta">${escapeHtml(q.modalidad)} · ${escapeHtml(q.camaras)} cámaras (${escapeHtml(q.tecnologia)}) · ${escapeHtml(q.zona)}</p>
            </div>
            <select class="status-select" data-quote-id="${q.id}" aria-label="Estado de cotización">
              <option value="pendiente" ${q.estado === "pendiente" ? "selected" : ""}>Pendiente</option>
              <option value="contactado" ${q.estado === "contactado" ? "selected" : ""}>Contactado</option>
              <option value="cerrado" ${q.estado === "cerrado" ? "selected" : ""}>Cerrado</option>
              <option value="descartado" ${q.estado === "descartado" ? "selected" : ""}>Descartado</option>
            </select>
          </div>
          <p class="portal-item-detail">${escapeHtml(q.grabador)} · Disco ${escapeHtml(q.disco_tb)} TB · ${escapeHtml(q.extras)} · ${formatoFecha(q.created_at)}</p>
          <div class="portal-item-actions">
            <a href="${waHref}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-sm">Seguimiento WhatsApp</a>
          </div>
        </article>
      `;
      })
      .join("");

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

  // Instalaciones Admin
  const iContainer = document.getElementById("admin-installations-list");
  if (!installations.length) {
    iContainer.innerHTML = '<p class="portal-empty">Aún no hay instalaciones registradas.</p>';
  } else {
    iContainer.innerHTML = installations
      .map(
        (inst) => `
        <article class="portal-item-card">
          <div class="portal-item-top">
            <div>
              <strong>${escapeHtml(inst.cliente_nombre)}</strong>
              <p class="portal-item-meta">${escapeHtml(inst.modalidad)} · ${escapeHtml(inst.direccion_zona)} ${inst.cliente_telefono ? `· ${escapeHtml(inst.cliente_telefono)}` : ""}</p>
            </div>
            <span class="status-pill status-${escapeHtml(inst.estado)}">${escapeHtml(inst.estado.replace("_", " "))}</span>
          </div>
          <p class="portal-item-detail"><strong>Equipos:</strong> ${escapeHtml(inst.equipos_resumen)}</p>
          ${inst.seriales ? `<p class="portal-item-detail"><strong>Seriales:</strong> ${escapeHtml(inst.seriales)}</p>` : ""}
          <div class="portal-item-dates">
            <span>Instalado: <strong>${formatoFecha(inst.fecha_instalacion)}</strong></span>
            <span>Garantía: <strong>${formatoFecha(inst.garantia_hasta)}</strong></span>
            <span>Próx. Mant.: <strong>${formatoFecha(inst.proximo_mantenimiento)}</strong></span>
          </div>
        </article>
      `
      )
      .join("");
  }

  // Tickets Admin
  document.getElementById("admin-tickets-count").textContent = String(tickets.length);
  const tContainer = document.getElementById("admin-tickets-list");
  if (!tickets.length) {
    tContainer.innerHTML = '<p class="portal-empty">No hay solicitudes de soporte registradas.</p>';
  } else {
    tContainer.innerHTML = tickets
      .map(
        (t) => `
        <article class="portal-item-card">
          <div class="portal-item-top">
            <div>
              <strong>${escapeHtml(t.asunto)}</strong>
              <p class="portal-item-meta">${escapeHtml(t.cliente_nombre || "Cliente")} ${t.cliente_telefono ? `· ${escapeHtml(t.cliente_telefono)}` : ""} · ${formatoFecha(t.created_at)}</p>
            </div>
            <select class="status-select" data-ticket-id="${t.id}" aria-label="Estado del ticket">
              <option value="abierta" ${t.estado === "abierta" ? "selected" : ""}>Abierta</option>
              <option value="en_proceso" ${t.estado === "en_proceso" ? "selected" : ""}>En proceso</option>
              <option value="resuelta" ${t.estado === "resuelta" ? "selected" : ""}>Resuelta</option>
            </select>
          </div>
          <p class="portal-item-detail">${escapeHtml(t.descripcion)}</p>
        </article>
      `
      )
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
