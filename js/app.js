/**
 * Servicio Integral PV C.A. — Lógica del sitio y Cotizador Interactivo
 *
 * =========================================================================
 * CONFIGURACIÓN EDITABLE DE PRECIOS Y CONTACTO
 * Modifica estos valores en USD cuando cambien los costos de equipos o mano
 * de obra. Toda la página (paquetes y cotizador) se actualiza automáticamente.
 * =========================================================================
 */
const NEGOCIO_CONFIG = {
  nombre: "Servicio Integral PV C.A.",
  representante: "Pedro Villarroel",
  ciudad: "Caracas, Venezuela",
  telefonoVisible: "0414-118-4141",
  whatsappNumero: "584141184141", // Formato internacional sin '+'
  instagramUrl: "https://www.instagram.com/serviciointegralpv_ccs/",
  instagramHandle: "@serviciointegralpv_ccs",

  // Precios referenciales de paquetes (USD)
  paquetes: {
    hogar4: 290,
    negocio8: 540,
    mantenimiento: 65,
  },

  // Precios unitarios referenciales para el cotizador interactivo (USD)
  cotizador: {
    // Precio estimado por cámara (equipo + cableado + instalación)
    camaraPorTecnologia: {
      hd: { nombre: "Analógica HD 1080p", precioCompra: 48, precioAlquilerMes: 14, gbPorDia: 18 },
      ip: { nombre: "IP Alta Definición (2MP–4MP)", precioCompra: 82, precioAlquilerMes: 22, gbPorDia: 28 },
      mixta: { nombre: "Mixta / Con cámara PTZ", precioCompra: 98, precioAlquilerMes: 26, gbPorDia: 32 },
    },

    // Recargo por tipo de ubicación (intemperie requiere caja estanca / tubería)
    ubicacionMultiplicador: {
      interior: { nombre: "Interior", factor: 1.0 },
      mixto: { nombre: "Interior y Exterior", factor: 1.08 },
      exterior: { nombre: "Exterior (Intemperie)", factor: 1.15 },
    },

    // Multiplicador según complejidad del inmueble
    inmuebleMultiplicador: {
      casa: { nombre: "Casa / Apartamento", factor: 1.0 },
      local: { nombre: "Local Comercial / Oficina", factor: 1.06 },
      galpon: { nombre: "Galpón / Edificio / Estacionamiento", factor: 1.16 },
    },

    // Costo base del grabador DVR / NVR según canales
    grabadorCompra: { 4: 75, 8: 115, 16: 185, 32: 310 },
    grabadorAlquilerMes: { 4: 20, 8: 32, 16: 52, 32: 85 },

    // Costo referencial de Disco Duro Vigilancia (Purple / SkyHawk)
    discoCompra: { 1: 58, 2: 85, 4: 135, 6: 185, 8: 245 },
    discoAlquilerMes: { 1: 10, 2: 15, 4: 24, 6: 32, 8: 42 },

    // Servicios adicionales opcionales (USD)
    extras: {
      biometrico: { nombre: "Control de Acceso Biométrico", compra: 220, alquilerMes: 45 },
      cerco: { nombre: "Cerco Eléctrico Perimetral", compra: 280, alquilerMes: 55 },
      alarma: { nombre: "Alarma / Sirena Estroboscópica", compra: 120, alquilerMes: 25 },
    },
  },
};

/* =========================================================================
   Estado actual del cotizador
   ========================================================================= */
const state = {
  modalidad: "alquiler", // "alquiler" | "financiamiento" | "suministro"
  inmueble: "casa",      // "casa" | "local" | "galpon"
  camaras: 4,
  tecnologia: "hd",      // "hd" | "ip" | "mixta"
  ubicacion: "mixto",    // "interior" | "mixto" | "exterior"
  dias: 15,              // 7 | 15 | 30
  extras: new Set(),
  zona: "",
};

/* =========================================================================
   Utilidades
   ========================================================================= */
function formatoUSD(valor) {
  return `$${Math.round(valor).toLocaleString("en-US")}`;
}

function construirEnlaceWhatsApp(mensaje) {
  return `https://wa.me/${NEGOCIO_CONFIG.whatsappNumero}?text=${encodeURIComponent(mensaje)}`;
}

function calcularCanales(camaras) {
  if (camaras <= 4) return 4;
  if (camaras <= 8) return 8;
  if (camaras <= 16) return 16;
  return 32;
}

function calcularDiscoTB(camaras, tecnologia, dias) {
  const gbDia = NEGOCIO_CONFIG.cotizador.camaraPorTecnologia[tecnologia].gbPorDia;
  const totalTB = (camaras * gbDia * dias) / 1000;
  if (totalTB <= 1) return 1;
  if (totalTB <= 2) return 2;
  if (totalTB <= 4) return 4;
  if (totalTB <= 6) return 6;
  return 8;
}

function calcularCotizacion() {
  const cfg = NEGOCIO_CONFIG.cotizador;
  const tech = cfg.camaraPorTecnologia[state.tecnologia];
  const ubi = cfg.ubicacionMultiplicador[state.ubicacion];
  const inm = cfg.inmuebleMultiplicador[state.inmueble];

  const canales = calcularCanales(state.camaras);
  const discoTB = calcularDiscoTB(state.camaras, state.tecnologia, state.dias);
  const esAlquiler = state.modalidad === "alquiler";
  const esFinanciamiento = state.modalidad === "financiamiento";

  const costoCamaras =
    state.camaras *
    (esAlquiler ? tech.precioAlquilerMes : tech.precioCompra) *
    ubi.factor *
    inm.factor;

  const costoGrabador = esAlquiler
    ? cfg.grabadorAlquilerMes[canales]
    : cfg.grabadorCompra[canales];

  const costoDisco = esAlquiler
    ? cfg.discoAlquilerMes[discoTB]
    : cfg.discoCompra[discoTB];

  let costoExtras = 0;
  const extrasNombres = [];
  state.extras.forEach((key) => {
    const item = cfg.extras[key];
    if (item) {
      costoExtras += esAlquiler ? item.alquilerMes : item.compra;
      extrasNombres.push(item.nombre);
    }
  });

  const subtotal = costoCamaras + costoGrabador + costoDisco + costoExtras;
  const rangoMin = Math.round((subtotal * 0.92) / 5) * 5;
  const rangoMax = Math.round((subtotal * 1.1) / 5) * 5;

  const tipoGrabador = state.tecnologia === "hd" ? "DVR" : "NVR";

  return {
    esAlquiler,
    esFinanciamiento,
    modalidad: state.modalidad,
    canales,
    tipoGrabador,
    discoTB,
    techNombre: tech.nombre,
    ubiNombre: ubi.nombre,
    inmNombre: inm.nombre,
    extrasNombres,
    rangoMin,
    rangoMax,
  };
}

function construirMensajeCotizacion(res) {
  const modalidadTxt = res.esAlquiler
    ? "Alquiler mensual de equipos"
    : res.esFinanciamiento
      ? "Financiamiento (suministro e instalación)"
      : "Suministro e instalación integral";
  const periodo = res.esAlquiler ? " / mes" : "";
  const extrasTxt = res.extrasNombres.length > 0 ? res.extrasNombres.join(", ") : "Ninguno";
  const zonaTxt = state.zona.trim() || "Por confirmar (Caracas)";

  return [
    `Hola ${NEGOCIO_CONFIG.nombre}, solicito una cotización desde su página web:`,
    ``,
    `• Modalidad: ${modalidadTxt}`,
    `• Tipo de lugar: ${res.inmNombre}`,
    `• Cantidad de cámaras: ${state.camaras} cámaras (${res.techNombre})`,
    `• Ubicación: ${res.ubiNombre}`,
    `• Grabación deseada: ${state.dias} días`,
    `• Equipo recomendado: ${res.tipoGrabador} ${res.canales} canales + Disco ${res.discoTB} TB`,
    `• Adicionales: ${extrasTxt}`,
    `• Zona: ${zonaTxt}`,
    `• Estimado web referencial: ${formatoUSD(res.rangoMin)} – ${formatoUSD(res.rangoMax)} USD${periodo}`,
    ``,
    `¿Podemos coordinar una inspección técnica o presupuesto formal?`,
  ].join("\n");
}

/* =========================================================================
   Renderizado de UI
   ========================================================================= */
function actualizarResumenCotizador() {
  const res = calcularCotizacion();
  const periodo = res.esAlquiler ? " / mes" : "";

  document.getElementById("summary-mode-tag").textContent = res.esAlquiler
    ? "Alquiler Mensual"
    : res.esFinanciamiento
      ? "Financiamiento"
      : "Suministro + Instalación";

  document.getElementById("summary-total").textContent = `${formatoUSD(res.rangoMin)} – ${formatoUSD(res.rangoMax)} USD${periodo}`;

  document.getElementById("summary-disclaimer").textContent = res.esAlquiler
    ? "Estimado mensual referencial en alquiler. Sujeto a duración del contrato e inspección."
    : res.esFinanciamiento
      ? "Estimado referencial del proyecto con opción de financiamiento en cuotas. Sujeto a inspección técnica."
      : "Estimado referencial en USD por suministro e instalación integral. Sujeto a inspección técnica y metraje.";

  document.getElementById("spec-inmueble").textContent = res.inmNombre;
  document.getElementById("spec-camaras").textContent = `${state.camaras} (${res.techNombre})`;
  document.getElementById("spec-grabador").textContent = `${res.tipoGrabador} de ${res.canales} canales`;
  document.getElementById("spec-disco").textContent = `${res.discoTB} TB Vigilancia (~${state.dias} días)`;
  document.getElementById("spec-ubicacion").textContent = res.ubiNombre;
  document.getElementById("spec-extras").textContent =
    res.extrasNombres.length > 0 ? res.extrasNombres.join(", ") : "Solo sistema CCTV";

  const mensaje = construirMensajeCotizacion(res);
  const waBtn = document.getElementById("btn-send-wa");
  waBtn.href = construirEnlaceWhatsApp(mensaje);
  waBtn.dataset.mensaje = mensaje;

  // Actualizar etiquetas de precios en extras según modalidad
  document.querySelectorAll("[data-extra-key]").forEach((label) => {
    const key = label.dataset.extraKey;
    const item = NEGOCIO_CONFIG.cotizador.extras[key];
    const priceEl = label.querySelector(".extra-price");
    if (item && priceEl) {
      priceEl.textContent = res.esAlquiler
        ? `+${formatoUSD(item.alquilerMes)}/mes`
        : `+${formatoUSD(item.compra)}`;
    }
  });
}

function inicializarPaquetes() {
  const map = [
    { id: "price-hogar4", val: NEGOCIO_CONFIG.paquetes.hogar4, btnId: "cta-hogar4", nombre: "Kit Hogar (4 Cámaras HD)" },
    { id: "price-negocio8", val: NEGOCIO_CONFIG.paquetes.negocio8, btnId: "cta-negocio8", nombre: "Kit Negocio (8 Cámaras HD/IP)" },
    { id: "price-mantenimiento", val: NEGOCIO_CONFIG.paquetes.mantenimiento, btnId: "cta-mantenimiento", nombre: "Mantenimiento Preventivo / Diagnóstico" },
  ];

  map.forEach(({ id, val, btnId, nombre }) => {
    const el = document.getElementById(id);
    if (el) el.textContent = formatoUSD(val);

    const btn = document.getElementById(btnId);
    if (btn) {
      const msg = `Hola ${NEGOCIO_CONFIG.nombre}, me interesa información sobre el paquete "${nombre}" (referencial desde ${formatoUSD(val)} USD).`;
      btn.href = construirEnlaceWhatsApp(msg);
    }
  });
}

function inicializarCotizador() {
  // Grupos de botones de selección única
  document.querySelectorAll("[data-choice-group]").forEach((group) => {
    const field = group.dataset.choiceGroup;
    group.querySelectorAll(".choice-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        group.querySelectorAll(".choice-btn").forEach((b) => {
          b.classList.remove("is-active");
          b.setAttribute("aria-pressed", "false");
        });
        btn.classList.add("is-active");
        btn.setAttribute("aria-pressed", "true");

        const val = btn.dataset.value;
        state[field] = field === "dias" ? Number(val) : val;
        actualizarResumenCotizador();
      });
    });
  });

  // Control de cantidad de cámaras (slider + botones - / +)
  const slider = document.getElementById("camera-slider");
  const countBadge = document.getElementById("camera-count");
  const btnMinus = document.getElementById("camera-minus");
  const btnPlus = document.getElementById("camera-plus");

  const setCamaras = (n) => {
    const clamped = Math.max(2, Math.min(32, Number(n)));
    state.camaras = clamped;
    slider.value = clamped;
    countBadge.textContent = `${clamped} cámaras`;
    actualizarResumenCotizador();
  };

  slider.addEventListener("input", (e) => setCamaras(e.target.value));
  btnMinus.addEventListener("click", () => setCamaras(state.camaras - 1));
  btnPlus.addEventListener("click", () => setCamaras(state.camaras + 1));

  // Extras checkboxes
  document.querySelectorAll("[data-extra-key]").forEach((label) => {
    const key = label.dataset.extraKey;
    const checkbox = label.querySelector('input[type="checkbox"]');
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) {
        state.extras.add(key);
        label.classList.add("is-checked");
      } else {
        state.extras.delete(key);
        label.classList.remove("is-checked");
      }
      actualizarResumenCotizador();
    });
  });

  // Zona en Caracas
  const zonaInput = document.getElementById("input-zona");
  zonaInput.addEventListener("input", (e) => {
    state.zona = e.target.value;
    actualizarResumenCotizador();
  });

  // Botón copiar resumen
  const btnCopy = document.getElementById("btn-copy-quote");
  const feedback = document.getElementById("copy-feedback");
  btnCopy.addEventListener("click", async () => {
    const mensaje = document.getElementById("btn-send-wa").dataset.mensaje || "";
    try {
      await navigator.clipboard.writeText(mensaje);
      feedback.textContent = "Resumen copiado al portapapeles.";
      setTimeout(() => {
        feedback.textContent = "";
      }, 2800);
    } catch {
      feedback.textContent = "Usa el botón de WhatsApp para enviar el resumen.";
    }
  });

  actualizarResumenCotizador();
}

function inicializarMenuMovil() {
  const toggle = document.getElementById("menu-toggle");
  const navMobile = document.getElementById("nav-mobile");
  if (!toggle || !navMobile) return;

  toggle.addEventListener("click", () => {
    const open = navMobile.classList.toggle("is-open");
    toggle.setAttribute("aria-expanded", String(open));
  });

  navMobile.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      navMobile.classList.remove("is-open");
      toggle.setAttribute("aria-expanded", "false");
    });
  });
}

function inicializarGaleria() {
  const filters = document.querySelectorAll(".filter-btn");
  const items = document.querySelectorAll(".gallery-item");

  filters.forEach((btn) => {
    btn.addEventListener("click", () => {
      filters.forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      const cat = btn.dataset.filter;

      items.forEach((item) => {
        const match = cat === "todos" || item.dataset.category === cat;
        item.classList.toggle("is-hidden", !match);
      });
    });
  });

  // Lightbox
  const lightbox = document.getElementById("lightbox");
  const lbImg = document.getElementById("lightbox-img");
  const lbTitle = document.getElementById("lightbox-title");
  const lbSub = document.getElementById("lightbox-sub");
  const lbClose = document.getElementById("lightbox-close");

  const closeLightbox = () => lightbox.classList.remove("is-open");

  items.forEach((item) => {
    item.addEventListener("click", () => {
      const img = item.querySelector("img");
      const title = item.querySelector("strong").textContent;
      const sub = item.querySelector("span").textContent;
      lbImg.src = img.src;
      lbImg.alt = img.alt;
      lbTitle.textContent = title;
      lbSub.textContent = sub;
      lightbox.classList.add("is-open");
    });
  });

  lbClose.addEventListener("click", closeLightbox);
  lightbox.addEventListener("click", (e) => {
    if (e.target === lightbox) closeLightbox();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && lightbox.classList.contains("is-open")) {
      closeLightbox();
    }
  });
}

function inicializarTema() {
  const toggle = document.getElementById("theme-toggle");
  if (!toggle) return;

  const STORAGE_KEY = "sipv-theme";
  const root = document.documentElement;
  const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");

  const obtenerTemaActual = () => {
    const attr = root.getAttribute("data-theme");
    if (attr === "dark" || attr === "light") return attr;
    return mediaQuery.matches ? "dark" : "light";
  };

  const aplicarTema = (tema, guardar = false) => {
    root.setAttribute("data-theme", tema);
    const esOscuro = tema === "dark";
    toggle.setAttribute("aria-pressed", String(esOscuro));
    toggle.setAttribute(
      "aria-label",
      esOscuro ? "Cambiar a modo claro" : "Cambiar a modo nocturno"
    );
    toggle.setAttribute(
      "title",
      esOscuro ? "Cambiar a modo claro" : "Cambiar a modo nocturno"
    );

    const labelEl = toggle.querySelector(".theme-toggle-label");
    if (labelEl) {
      labelEl.textContent = esOscuro ? "Claro" : "Nocturno";
    }

    if (guardar) {
      try {
        localStorage.setItem(STORAGE_KEY, tema);
      } catch {
        // Ignorar si localStorage no está disponible
      }
    }
  };

  // Sincronizar estado inicial del botón con el tema activo
  aplicarTema(obtenerTemaActual(), false);

  toggle.addEventListener("click", () => {
    const siguiente = obtenerTemaActual() === "dark" ? "light" : "dark";
    aplicarTema(siguiente, true);
  });

  // Si el usuario no guardó preferencia manual, acompañar cambios del sistema
  if (mediaQuery.addEventListener) {
    mediaQuery.addEventListener("change", (e) => {
      try {
        if (!localStorage.getItem(STORAGE_KEY)) {
          aplicarTema(e.matches ? "dark" : "light", false);
        }
      } catch {
        aplicarTema(e.matches ? "dark" : "light", false);
      }
    });
  }
}

document.addEventListener("DOMContentLoaded", () => {
  inicializarTema();
  inicializarMenuMovil();
  inicializarPaquetes();
  inicializarCotizador();
  inicializarGaleria();
});
