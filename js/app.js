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
  // Opcional: pega aquí tu ID de Google Analytics 4 (ej. "G-XXXXXXXXXX") para activar analítica
  gaMeasurementId: "",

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

function calcularCotizacion(targetState = state) {
  const cfg = NEGOCIO_CONFIG.cotizador;
  const tech = cfg.camaraPorTecnologia[targetState.tecnologia];
  const ubi = cfg.ubicacionMultiplicador[targetState.ubicacion];
  const inm = cfg.inmuebleMultiplicador[targetState.inmueble];

  const canales = calcularCanales(targetState.camaras);
  const discoTB = calcularDiscoTB(targetState.camaras, targetState.tecnologia, targetState.dias);
  const esAlquiler = targetState.modalidad === "alquiler";
  const esFinanciamiento = targetState.modalidad === "financiamiento";

  const costoCamaras =
    targetState.camaras *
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
  const extrasSet = targetState.extras || new Set();
  extrasSet.forEach((key) => {
    const item = cfg.extras[key];
    if (item) {
      costoExtras += esAlquiler ? item.alquilerMes : item.compra;
      extrasNombres.push(item.nombre);
    }
  });

  const subtotal = costoCamaras + costoGrabador + costoDisco + costoExtras;
  const rangoMin = Math.round((subtotal * 0.92) / 5) * 5;
  const rangoMax = Math.round((subtotal * 1.1) / 5) * 5;

  const tipoGrabador = targetState.tecnologia === "hd" ? "DVR" : "NVR";

  return {
    esAlquiler,
    esFinanciamiento,
    modalidad: targetState.modalidad,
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

  const totalEl = document.getElementById("summary-total");
  totalEl.textContent = `${formatoUSD(res.rangoMin)} – ${formatoUSD(res.rangoMax)} USD${periodo}`;
  totalEl.classList.remove("is-pop");
  void totalEl.offsetWidth;
  totalEl.classList.add("is-pop");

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
  if (!document.getElementById("camera-slider")) return;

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

  // Botón descargar presupuesto en PDF
  const btnPdf = document.getElementById("btn-download-pdf");
  if (btnPdf) {
    btnPdf.addEventListener("click", async () => {
      const originalHtml = btnPdf.innerHTML;
      btnPdf.disabled = true;
      btnPdf.textContent = "Generando PDF...";
      try {
        registrarCotizacionEnSupabase("pdf");
        await generarPresupuestoPDF();
        feedback.textContent = "Presupuesto PDF descargado correctamente.";
        setTimeout(() => {
          feedback.textContent = "";
        }, 3200);
      } catch {
        feedback.textContent = "No se pudo generar el PDF. Intenta de nuevo o usa WhatsApp.";
      } finally {
        btnPdf.disabled = false;
        btnPdf.innerHTML = originalHtml;
      }
    });
  }

  // Registrar automáticamente cotización al hacer clic en WhatsApp (si Supabase está activo)
  const btnSendWa = document.getElementById("btn-send-wa");
  if (btnSendWa) {
    btnSendWa.addEventListener("click", () => {
      registrarCotizacionEnSupabase("whatsapp");
    });
  }

  // Pre-configuración desde URLSearchParams (ej. desde el Asistente rápido)
  try {
    const params = new URLSearchParams(window.location.search);
    const modalidadMap = {
      alquiler: "alquiler",
      financiamiento: "financiamiento",
      suministro: "suministro",
      instalacion: "suministro",
    };
    const inmuebleMap = {
      casa: "casa",
      local: "local",
      comercio: "local",
      galpon: "galpon",
      edificio: "galpon",
    };
    const tecnologiasValidas = new Set(["hd", "ip", "mixta"]);
    const ubicacionesValidas = new Set(["interior", "mixto", "exterior"]);
    const diasValidos = new Set([7, 15, 30]);

    const pModalidad = (params.get("modalidad") || "").toLowerCase();
    if (modalidadMap[pModalidad]) {
      state.modalidad = modalidadMap[pModalidad];
    }

    const pInmueble = (params.get("inmueble") || "").toLowerCase();
    if (inmuebleMap[pInmueble]) {
      state.inmueble = inmuebleMap[pInmueble];
    }

    const pCamaras = Number(params.get("camaras"));
    if (Number.isInteger(pCamaras) && pCamaras >= 2 && pCamaras <= 32) {
      state.camaras = pCamaras;
    }

    const pTecnologia = (params.get("tecnologia") || "").toLowerCase();
    if (tecnologiasValidas.has(pTecnologia)) {
      state.tecnologia = pTecnologia;
    }

    const pUbicacion = (params.get("ubicacion") || "").toLowerCase();
    if (ubicacionesValidas.has(pUbicacion)) {
      state.ubicacion = pUbicacion;
    }

    const pDias = Number(params.get("dias"));
    if (diasValidos.has(pDias)) {
      state.dias = pDias;
    }

    // Sincronizar UI con el estado actual
    document.querySelectorAll("[data-choice-group]").forEach((group) => {
      const field = group.dataset.choiceGroup;
      const expected = String(state[field]);
      group.querySelectorAll(".choice-btn").forEach((btn) => {
        const isMatch = btn.dataset.value === expected;
        btn.classList.toggle("is-active", isMatch);
        btn.setAttribute("aria-pressed", String(isMatch));
      });
    });

    slider.value = state.camaras;
    if (countBadge) {
      countBadge.textContent = `${state.camaras} cámaras`;
    }

    if (params.get("from") === "asistente") {
      const prefillBanner = document.getElementById("quoter-prefill-banner");
      const prefillClose = document.getElementById("quoter-prefill-close");
      if (prefillBanner) {
        prefillBanner.hidden = false;
        if (prefillClose) {
          prefillClose.addEventListener("click", () => {
            prefillBanner.hidden = true;
          });
        }
      }
    }
  } catch {
    // Ignorar errores de parseo de query string
  }

  actualizarResumenCotizador();
}

async function registrarCotizacionEnSupabase(origen = "web") {
  try {
    if (typeof getSupabaseClient !== "function") return;
    const sb = getSupabaseClient();
    if (!sb) return;

    const res = calcularCotizacion();
    const modalidadTxt = res.esAlquiler
      ? "Alquiler Mensual"
      : res.esFinanciamiento
        ? "Financiamiento"
        : "Suministro e Instalación";

    let userId = null;
    let clienteNombre = "";
    let clienteTelefono = "";

    const { data } = await sb.auth.getSession();
    if (data?.session?.user) {
      userId = data.session.user.id;
      clienteNombre = data.session.user.user_metadata?.full_name || "";
      clienteTelefono = data.session.user.user_metadata?.phone || "";
    }

    await sb.from("cotizaciones").insert({
      user_id: userId,
      cliente_nombre: clienteNombre,
      cliente_telefono: clienteTelefono,
      modalidad: modalidadTxt,
      inmueble: res.inmNombre,
      camaras: state.camaras,
      tecnologia: res.techNombre,
      ubicacion: res.ubiNombre,
      dias_grabacion: state.dias,
      grabador: `${res.tipoGrabador} de ${res.canales} canales`,
      disco_tb: res.discoTB,
      extras: res.extrasNombres.length > 0 ? res.extrasNombres.join(", ") : "Solo sistema CCTV",
      zona: state.zona.trim() || "Por confirmar (Caracas)",
      rango_min: res.rangoMin,
      rango_max: res.rangoMax,
      origen,
    });
  } catch {
    // Nunca interrumpir WhatsApp ni PDF si falla la red
  }
}

function cargarLogoDataURL(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth || 128;
        canvas.height = img.naturalHeight || 128;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL("image/png"));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function generarPresupuestoPDF() {
  const res = calcularCotizacion();
  const periodo = res.esAlquiler ? " / mes" : "";
  const modalidadTxt = res.esAlquiler
    ? "Alquiler Mensual de Equipos"
    : res.esFinanciamiento
      ? "Financiamiento (Suministro e Instalación)"
      : "Suministro e Instalación Integral";
  const extrasTxt =
    res.extrasNombres.length > 0 ? res.extrasNombres.join(", ") : "Solo sistema CCTV";
  const zonaTxt = state.zona.trim() || "Por confirmar (Caracas / Gran Caracas)";

  const hoy = new Date();
  const fechaStr = hoy.toLocaleDateString("es-VE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const stamp = `${hoy.getFullYear()}${String(hoy.getMonth() + 1).padStart(2, "0")}${String(
    hoy.getDate()
  ).padStart(2, "0")}`;
  const refCode = `SIPV-${stamp}-${String(Math.floor(1000 + Math.random() * 9000))}`;

  if (!window.jspdf || !window.jspdf.jsPDF) {
    window.print();
    return;
  }

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const logoDataUrl = await cargarLogoDataURL("assets/logo.png");

  // Encabezado corporativo azul marino
  doc.setFillColor(11, 27, 50);
  doc.rect(0, 0, 210, 42, "F");

  // Acento cian inferior en el encabezado
  doc.setFillColor(6, 182, 212);
  doc.rect(0, 42, 210, 1.8, "F");

  if (logoDataUrl) {
    doc.addImage(logoDataUrl, "PNG", 14, 7, 26, 26);
  }

  const titleX = logoDataUrl ? 45 : 16;
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text(NEGOCIO_CONFIG.nombre, titleX, 17);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text("Seguridad Electrónica · CCTV, Control de Acceso y Cercos Eléctricos", titleX, 24);
  doc.text(
    `Tel / WhatsApp: ${NEGOCIO_CONFIG.telefonoVisible}  |  ${NEGOCIO_CONFIG.instagramHandle}  |  Caracas, VE`,
    titleX,
    31
  );

  // Datos del documento
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("PRESUPUESTO REFERENCIAL DE SEGURIDAD", 16, 56);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Referencia: ${refCode}`, 16, 63);
  doc.text(`Fecha de emisión: ${fechaStr}`, 140, 63);

  // Caja de total estimado
  doc.setFillColor(240, 249, 255);
  doc.setDrawColor(14, 165, 233);
  doc.setLineWidth(0.5);
  doc.roundedRect(16, 70, 178, 28, 3, 3, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(2, 132, 199);
  doc.text(`MODALIDAD: ${modalidadTxt.toUpperCase()}`, 22, 78);

  doc.setFontSize(18);
  doc.setTextColor(11, 27, 50);
  doc.text(
    `${formatoUSD(res.rangoMin)} – ${formatoUSD(res.rangoMax)} USD${periodo}`,
    22,
    88
  );

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    "Estimado referencial generado en línea. Sujeto a inspección técnica y metraje real de cableado.",
    22,
    94
  );

  // Tabla de especificaciones técnicas
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(11, 27, 50);
  doc.text("Especificaciones técnicas recomendadas", 16, 110);

  const filas = [
    ["Modalidad del servicio", modalidadTxt],
    ["Tipo de inmueble", res.inmNombre],
    ["Cantidad y tecnología", `${state.camaras} cámaras — ${res.techNombre}`],
    ["Grabador recomendado", `${res.tipoGrabador} de ${res.canales} canales`],
    ["Almacenamiento sugerido", `Disco Duro Vigilancia ${res.discoTB} TB (~${state.dias} días)`],
    ["Ubicación de cámaras", res.ubiNombre],
    ["Servicios adicionales", extrasTxt],
    ["Zona de instalación", zonaTxt],
  ];

  let y = 116;
  filas.forEach(([label, value], idx) => {
    if (idx % 2 === 0) {
      doc.setFillColor(248, 250, 252);
      doc.rect(16, y, 178, 10, "F");
    }
    doc.setDrawColor(226, 232, 240);
    doc.line(16, y + 10, 194, y + 10);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    doc.text(label, 20, y + 6.5);

    doc.setFont("helvetica", "normal");
    doc.setTextColor(15, 23, 42);
    doc.text(doc.splitTextToSize(value, 102)[0], 86, y + 6.5);
    y += 10;
  });

  // Beneficios incluidos
  y += 10;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(11, 27, 50);
  doc.text("Qué incluye nuestro servicio integral", 16, y);

  const beneficios = [
    "• Configuración completa para monitoreo en vivo 24/7 desde celulares (iOS y Android).",
    "• Instalación limpia y prolija con personal técnico uniformado en Caracas y Gran Caracas.",
    "• Equipos originales con garantía y acompañamiento técnico post-instalación.",
    "• Opción de respaldo eléctrico (UPS / mini-UPS) para mantener grabación durante cortes de luz.",
  ];

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  y += 7;
  beneficios.forEach((linea) => {
    doc.text(linea, 18, y);
    y += 6;
  });

  // Pie de página
  doc.setDrawColor(203, 213, 225);
  doc.line(16, 268, 194, 268);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(11, 27, 50);
  doc.text(
    `Atención directa: ${NEGOCIO_CONFIG.representante} — ${NEGOCIO_CONFIG.nombre}`,
    16,
    275
  );
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Llamadas y WhatsApp: ${NEGOCIO_CONFIG.telefonoVisible}  ·  Instagram: ${NEGOCIO_CONFIG.instagramHandle}`,
    16,
    281
  );

  doc.save(`Presupuesto-Servicio-Integral-PV-${stamp}.pdf`);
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
  const lightbox = document.getElementById("lightbox");
  if (!lightbox) return;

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

    // Sincronizar barra de estado móvil (PWA) con el tema activo
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", esOscuro ? "#05070d" : "#ffffff");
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
  const temaInicial = obtenerTemaActual();
  aplicarTema(temaInicial, false);

  // Precargar y decodificar en segundo plano el logo alterno para evitar tirones en el primer clic
  const precargarLogoAlterno = () => {
    const selector = temaInicial === "dark" ? ".logo-light" : ".logo-dark";
    const altEl = document.querySelector(selector);
    if (altEl && altEl.getAttribute("src")) {
      const img = new Image();
      img.src = altEl.getAttribute("src");
      if (typeof img.decode === "function") img.decode().catch(() => {});
    }
  };
  if ("requestIdleCallback" in window) {
    window.requestIdleCallback(precargarLogoAlterno, { timeout: 1500 });
  } else {
    setTimeout(precargarLogoAlterno, 300);
  }

  toggle.addEventListener("click", () => {
    const siguiente = obtenerTemaActual() === "dark" ? "light" : "dark";
    root.classList.add("theme-switching");
    aplicarTema(siguiente, true);
    void root.offsetWidth;
    requestAnimationFrame(() => {
      root.classList.remove("theme-switching");
    });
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

function cargarAnaliticaGA4(measurementId) {
  if (!measurementId || window.__sipvGaLoaded) return;
  window.__sipvGaLoaded = true;
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  document.head.appendChild(script);
  window.dataLayer = window.dataLayer || [];
  function gtag() {
    window.dataLayer.push(arguments);
  }
  gtag("js", new Date());
  gtag("config", measurementId, { anonymize_ip: true });
}

function inicializarCookiesYAnalitica() {
  const banner = document.getElementById("cookie-banner");
  const btnAccept = document.getElementById("cookie-accept");
  const btnEssential = document.getElementById("cookie-essential");
  const KEY = "sipv-cookie-consent";

  let consent = null;
  try {
    consent = localStorage.getItem(KEY);
  } catch {
    consent = null;
  }

  if (consent === "all") {
    cargarAnaliticaGA4(NEGOCIO_CONFIG.gaMeasurementId);
    return;
  }
  if (consent === "essential" || !banner) return;

  banner.classList.add("is-visible");

  const guardar = (valor) => {
    try {
      localStorage.setItem(KEY, valor);
    } catch {
      // Ignorar si localStorage no está disponible
    }
    banner.classList.remove("is-visible");
    if (valor === "all") {
      cargarAnaliticaGA4(NEGOCIO_CONFIG.gaMeasurementId);
    }
  };

  if (btnAccept) btnAccept.addEventListener("click", () => guardar("all"));
  if (btnEssential) btnEssential.addEventListener("click", () => guardar("essential"));
}

function inicializarAnimaciones() {
  // 1. Barra de progreso de lectura en el borde superior
  let progressBar = document.querySelector(".scroll-progress-bar");
  if (!progressBar) {
    progressBar = document.createElement("div");
    progressBar.className = "scroll-progress-bar";
    progressBar.setAttribute("aria-hidden", "true");
    document.body.prepend(progressBar);
  }

  const header = document.querySelector(".site-header");
  const actualizarScroll = () => {
    const scrollTop = window.scrollY || document.documentElement.scrollTop;
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const ratio = docHeight > 0 ? Math.min(1, Math.max(0, scrollTop / docHeight)) : 0;
    progressBar.style.transform = `scaleX(${ratio})`;
    if (header) {
      header.classList.toggle("is-scrolled", scrollTop > 18);
    }
  };
  actualizarScroll();
  window.addEventListener("scroll", actualizarScroll, { passive: true });

  // 2. Scroll-reveal progresivo con stagger en tarjetas y secciones
  const selectors = [
    ".home-showcase-photo",
    ".hub-link-card",
    ".quiz-card",
    ".home-trust-card",
    ".service-card",
    ".process-step",
    ".package-card",
    ".gallery-item",
    ".before-after-banner",
    ".visual-lab-card",
    ".caracas-map-shell",
    ".ups-form-card",
    ".ups-result-card",
    ".testimonial-card",
    ".faq-item",
    ".about-photo-card",
  ];

  const targets = Array.from(document.querySelectorAll(selectors.join(", ")));
  if (!targets.length) return;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reducedMotion || typeof IntersectionObserver === "undefined") return;

  const revelarElemento = (el) => {
    el.classList.add("is-revealed");
  };

  // Asignar pequeños retardos escalonados solo a elementos fuera del viewport inicial
  const parentCounts = new WeakMap();
  const pendingTargets = [];
  const vh = window.innerHeight || 800;

  targets.forEach((el) => {
    const rect = el.getBoundingClientRect();
    // Si ya está visible en pantalla al cargar, no ocultarlo nunca
    if (rect.top < vh * 0.95) return;

    const parent = el.parentElement;
    const idx = parent ? parentCounts.get(parent) || 0 : 0;
    if (parent) parentCounts.set(parent, idx + 1);
    el.style.setProperty("--reveal-delay", `${Math.min(idx * 60, 220)}ms`);
    el.classList.add("js-reveal");
    pendingTargets.push(el);
  });

  if (!pendingTargets.length) return;

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          revelarElemento(entry.target);
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.01, rootMargin: "0px 0px 80px 0px" }
  );

  pendingTargets.forEach((el) => observer.observe(el));

  // Respaldo de seguridad: en navegadores móviles/WebViews si algo no disparó, revelarlo al hacer scroll o tras restauración bfcache
  const revelarVisibles = () => {
    const h = window.innerHeight || 800;
    pendingTargets.forEach((el) => {
      if (el.classList.contains("is-revealed")) return;
      if (el.getBoundingClientRect().top < h + 120) {
        revelarElemento(el);
        observer.unobserve(el);
      }
    });
  };
  window.addEventListener("scroll", revelarVisibles, { passive: true });
  window.addEventListener("pageshow", () => pendingTargets.forEach(revelarElemento));
}

function inicializarAntesDespues() {
  const sliders = document.querySelectorAll(".ba-slider");
  if (!sliders.length) return;

  sliders.forEach((slider) => {
    const range = slider.querySelector(".ba-range");
    if (!range) return;

    const actualizarPosicion = (val) => {
      const clamped = Math.max(0, Math.min(100, Number(val)));
      slider.style.setProperty("--ba-pos", `${clamped}%`);
    };

    range.addEventListener("input", (e) => actualizarPosicion(e.target.value));
    range.addEventListener("change", (e) => actualizarPosicion(e.target.value));
    actualizarPosicion(range.value);
  });
}

function inicializarFormularioInspeccion() {
  const form = document.getElementById("inspection-form");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const nombre = document.getElementById("insp-nombre").value.trim();
    const telefono = document.getElementById("insp-telefono").value.trim();
    const zona = document.getElementById("insp-zona").value.trim();
    const tipo = document.getElementById("insp-tipo").value;
    const horario = document.getElementById("insp-horario").value;
    const fb = document.getElementById("inspection-feedback");

    // Guardar en Supabase (si está conectado) para verlo en el Panel Admin
    try {
      if (typeof getSupabaseClient === "function") {
        const sb = getSupabaseClient();
        if (sb) {
          let userId = null;
          const { data } = await sb.auth.getSession();
          if (data?.session?.user) userId = data.session.user.id;
          await sb.from("cotizaciones").insert({
            user_id: userId,
            cliente_nombre: nombre,
            cliente_telefono: telefono,
            modalidad: "Inspección Técnica",
            inmueble: tipo,
            camaras: 0,
            tecnologia: "Por evaluar en sitio",
            ubicacion: "Por evaluar",
            dias_grabacion: 15,
            grabador: "Por recomendar",
            disco_tb: 0,
            extras: `Horario: ${horario}`,
            zona,
            rango_min: 0,
            rango_max: 0,
            origen: "inspeccion",
          });
        }
      }
    } catch {
      // No bloquear WhatsApp si falla la red
    }

    const msg = [
      `Hola ${NEGOCIO_CONFIG.nombre}, deseo agendar una inspección técnica en Caracas:`,
      ``,
      `• Nombre: ${nombre}`,
      `• Teléfono: ${telefono}`,
      `• Zona: ${zona}`,
      `• Tipo de espacio: ${tipo}`,
      `• Horario preferido: ${horario}`,
    ].join("\n");

    if (fb) {
      fb.textContent = "¡Solicitud registrada! Abriendo WhatsApp para confirmar la visita...";
      fb.className = "portal-alert portal-alert-success";
    }

    window.open(construirEnlaceWhatsApp(msg), "_blank", "noopener,noreferrer");
    form.reset();
  });
}

function inicializarAsistente() {
  const section = document.getElementById("asistente-sistema");
  if (!section) return;

  const steps = Array.from(section.querySelectorAll("[data-quiz-step]"));
  const pills = Array.from(section.querySelectorAll("[data-quiz-pill]"));
  const progressFill = document.getElementById("quiz-progress-fill");
  const progressTrack = section.querySelector(".quiz-progress-track");
  const resultBox = document.getElementById("quiz-result");
  const resetBtn = document.getElementById("quiz-reset-btn");

  const resTitle = document.getElementById("quiz-res-title");
  const resSubtitle = document.getElementById("quiz-res-subtitle");
  const resMode = document.getElementById("quiz-res-mode");
  const resPrice = document.getElementById("quiz-res-price");
  const resCams = document.getElementById("quiz-res-cams");
  const resRecorder = document.getElementById("quiz-res-recorder");
  const resDisk = document.getElementById("quiz-res-disk");
  const ctaLink = document.getElementById("quiz-cta-cotizador");

  const quizState = {
    inmueble: null,  // "casa" | "comercio" | "edificio"
    modalidad: null, // "alquiler" | "financiamiento" | "instalacion"
    cobertura: null, // "4" | "8" | "12"
  };

  let pasoActual = 1;

  const actualizarProgreso = (paso) => {
    const esResultado = paso === 4;
    const porcentaje = esResultado ? 100 : Math.round((paso / 3) * 100);

    if (progressFill) {
      progressFill.style.width = `${porcentaje}%`;
    }
    if (progressTrack) {
      progressTrack.setAttribute("aria-valuenow", String(porcentaje));
    }

    pills.forEach((pill) => {
      const num = Number(pill.dataset.quizPill);
      pill.classList.toggle("is-active", !esResultado && num === paso);
      pill.classList.toggle("is-done", esResultado || num < paso);
    });
  };

  const mostrarPaso = (paso) => {
    pasoActual = paso;
    const esResultado = paso === 4;

    steps.forEach((stepEl) => {
      const num = Number(stepEl.dataset.quizStep);
      const activo = !esResultado && num === paso;
      stepEl.hidden = !activo;
      stepEl.classList.toggle("is-active", activo);
    });

    if (resultBox) {
      resultBox.hidden = !esResultado;
      resultBox.classList.toggle("is-active", esResultado);
    }

    actualizarProgreso(paso);
  };

  const renderizarResultado = () => {
    const inmuebleMap = {
      casa: "casa",
      comercio: "local",
      edificio: "galpon",
    };
    const modalidadMap = {
      alquiler: "alquiler",
      financiamiento: "financiamiento",
      instalacion: "suministro",
    };
    const nombresSistema = {
      casa: "Sistema Residencial",
      comercio: "Sistema Comercial",
      edificio: "Sistema Corporativo / Perimetral",
    };
    const modalidadLabels = {
      alquiler: "Alquiler Mensual",
      financiamiento: "Financiamiento en cuotas",
      suministro: "Suministro e Instalación",
    };

    const inmueble = inmuebleMap[quizState.inmueble] || "casa";
    const modalidad = modalidadMap[quizState.modalidad] || "alquiler";
    const camaras = Number(quizState.cobertura) || 4;
    const tecnologia = quizState.inmueble === "casa" && camaras <= 4 ? "hd" : "ip";
    const ubicacion = quizState.inmueble === "edificio" ? "exterior" : "mixto";
    const dias = camaras >= 12 || (quizState.inmueble === "edificio" && camaras >= 8) ? 30 : 15;

    const res = calcularCotizacion({
      modalidad,
      inmueble,
      camaras,
      tecnologia,
      ubicacion,
      dias,
      extras: new Set(),
    });

    const periodo = res.esAlquiler ? " / mes" : "";
    const techTag = tecnologia === "hd" ? "HD 1080p" : "IP Alta Definición";
    const baseTitulo = nombresSistema[quizState.inmueble] || "Sistema CCTV";

    if (resTitle) {
      resTitle.textContent = `${baseTitulo} · ${camaras} Cámaras ${techTag}`;
    }
    if (resSubtitle) {
      resSubtitle.textContent = `Configuración sugerida para ${res.inmNombre} con vista en vivo 24/7 desde tu celular.`;
    }
    if (resMode) {
      resMode.textContent = modalidadLabels[modalidad] || "Alquiler Mensual";
    }
    if (resPrice) {
      resPrice.textContent = `${formatoUSD(res.rangoMin)} – ${formatoUSD(res.rangoMax)} USD${periodo}`;
    }
    if (resCams) {
      resCams.textContent = `${camaras} cámaras · ${res.techNombre}`;
    }
    if (resRecorder) {
      resRecorder.textContent = `${res.tipoGrabador} de ${res.canales} canales`;
    }
    if (resDisk) {
      resDisk.textContent = `${res.discoTB} TB Vigilancia (~${dias} días)`;
    }

    if (ctaLink) {
      const qs = new URLSearchParams({
        modalidad,
        inmueble,
        camaras: String(camaras),
        tecnologia,
        ubicacion,
        dias: String(dias),
        from: "asistente",
      });
      ctaLink.href = `cotizador.html?${qs.toString()}`;
    }

    mostrarPaso(4);
  };

  section.querySelectorAll(".quiz-option-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const field = btn.dataset.quizField;
      const value = btn.dataset.quizValue;
      if (!field || !value) return;

      quizState[field] = value;

      const stepEl = btn.closest("[data-quiz-step]");
      if (stepEl) {
        stepEl.querySelectorAll(".quiz-option-btn").forEach((other) => {
          other.classList.remove("is-selected");
          other.setAttribute("aria-pressed", "false");
        });
      }
      btn.classList.add("is-selected");
      btn.setAttribute("aria-pressed", "true");

      if (pasoActual === 1) {
        mostrarPaso(2);
      } else if (pasoActual === 2) {
        mostrarPaso(3);
      } else {
        renderizarResultado();
      }
    });
  });

  section.querySelectorAll("[data-quiz-back]").forEach((backBtn) => {
    backBtn.addEventListener("click", () => {
      if (pasoActual > 1 && pasoActual <= 3) {
        mostrarPaso(pasoActual - 1);
      }
    });
  });

  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      quizState.inmueble = null;
      quizState.modalidad = null;
      quizState.cobertura = null;
      section.querySelectorAll(".quiz-option-btn").forEach((btn) => {
        btn.classList.remove("is-selected");
        btn.setAttribute("aria-pressed", "false");
      });
      mostrarPaso(1);
    });
  }

  mostrarPaso(1);
}

function inicializarCalculadoraUPS() {
  const section = document.getElementById("calculadora-ups");
  if (!section) return;

  const slider = document.getElementById("ups-cams-slider");
  const countBadge = document.getElementById("ups-cams-count");
  const btnMinus = document.getElementById("ups-cams-minus");
  const btnPlus = document.getElementById("ups-cams-plus");
  const dvrCheckbox = document.getElementById("ups-include-dvr");
  const routerCheckbox = document.getElementById("ups-include-router");
  const modelBtns = Array.from(section.querySelectorAll("[data-ups-model]"));

  const wattsEl = document.getElementById("ups-watts");
  const hoursEl = document.getElementById("ups-hours");
  const barFill = document.getElementById("ups-bar-fill");
  const barTrack = document.getElementById("ups-bar-track");
  const barLabel = document.getElementById("ups-bar-label");
  const specModelEl = document.getElementById("ups-spec-model");
  const specLoadEl = document.getElementById("ups-spec-load");
  const tipEl = document.getElementById("ups-tip");
  const waBtn = document.getElementById("ups-wa-btn");

  if (!slider || !wattsEl || !hoursEl || !barFill || !tipEl || !waBtn) return;

  const UPS_MODELOS = {
    miniups: { nombre: "Mini-UPS DC 12V", wh: 38, detalle: "~38 Wh útiles" },
    ups600: { nombre: "UPS 600VA", wh: 65, detalle: "~65 Wh útiles" },
    ups1000: { nombre: "UPS 1000VA", wh: 130, detalle: "~130 Wh útiles" },
    ups1500: { nombre: "UPS 1500VA", wh: 210, detalle: "~210 Wh útiles" },
  };

  const upsState = {
    camaras: Math.max(2, Math.min(16, Number(slider.value) || 4)),
    incluirDvr: dvrCheckbox ? dvrCheckbox.checked : true,
    incluirRouter: routerCheckbox ? routerCheckbox.checked : true,
    modelo: "ups1000",
  };

  const activeBtn = modelBtns.find((b) => b.classList.contains("is-active"));
  if (activeBtn && UPS_MODELOS[activeBtn.dataset.upsModel]) {
    upsState.modelo = activeBtn.dataset.upsModel;
  }

  const formatearAutonomia = (horas) => {
    const totalMin = Math.round(horas * 60);
    if (totalMin < 60) {
      const mins = totalMin >= 20 ? Math.round(totalMin / 5) * 5 : Math.max(5, totalMin);
      return `~${mins} min`;
    }
    const redondeado = Math.round(totalMin / 5) * 5;
    const h = Math.floor(redondeado / 60);
    const m = redondeado % 60;
    return m === 0 ? `~${h} h` : `~${h} h ${m} min`;
  };

  const generarConsejo = (horas) => {
    if (horas < 1.5) {
      if (upsState.modelo === "miniups" || upsState.modelo === "ups600") {
        return "Autonomía corta para apagones prolongados. Te recomendamos subir a un UPS 1000VA o 1500VA para respaldar tus cámaras y grabador por más tiempo.";
      }
      if (upsState.modelo === "ups1000") {
        return "Con esta carga te sugerimos subir a un UPS 1500VA o dedicar un Mini-UPS DC 12V independiente al router para extender la grabación.";
      }
      return "Para sistemas grandes de varias cámaras, te recomendamos combinar un UPS 1500VA para el grabador/cámaras más un Mini-UPS DC 12V dedicado al router.";
    }
    if (horas < 3) {
      if (upsState.incluirRouter) {
        return "Con tu router conectado mantienes vista en vivo desde el celular incluso sin luz. Si en tu zona los cortes superan las 3 horas, un UPS de mayor capacidad te dará mayor margen.";
      }
      return "Tus cámaras seguirán grabando localmente en el disco duro sin interrupción. Tip: suma el router/módem o un Mini-UPS DC 12V si también deseas verlas desde el celular sin luz.";
    }
    if (upsState.incluirRouter) {
      return "Excelente configuración para cortes eléctricos en Venezuela: mantienes grabación continua y visualización remota desde tu celular por más de 3 horas.";
    }
    return "Muy buena autonomía de grabación continua en el disco duro. Si necesitas monitorear en vivo desde el teléfono durante un corte, marca también el Router Wi-Fi + Módem.";
  };

  const actualizarCalculadoraUPS = () => {
    const modeloCfg = UPS_MODELOS[upsState.modelo] || UPS_MODELOS.ups1000;
    const wattsExactos =
      upsState.camaras * 4.5 +
      (upsState.incluirDvr ? 15 : 0) +
      (upsState.incluirRouter ? 14 : 0);
    const wattsMostrados = Math.round(wattsExactos);
    const horas = wattsExactos > 0 ? modeloCfg.wh / wattsExactos : 0;
    const autonomiaTxt = formatearAutonomia(horas);
    const porcentaje = Math.max(6, Math.min(100, Math.round((horas / 8) * 100)));

    let nivelClase = "is-low";
    let nivelTexto = "Autonomía corta (< 1.5h)";
    if (horas >= 3) {
      nivelClase = "is-high";
      nivelTexto = "Autonomía óptima (3h+)";
    } else if (horas >= 1.5) {
      nivelClase = "is-mid";
      nivelTexto = "Respaldo intermedio";
    }

    if (countBadge) {
      countBadge.textContent = `${upsState.camaras} cámaras`;
    }
    wattsEl.textContent = `~${wattsMostrados} W`;
    hoursEl.textContent = autonomiaTxt;

    barFill.style.width = `${porcentaje}%`;
    barFill.classList.remove("is-high", "is-mid", "is-low");
    barFill.classList.add(nivelClase);

    if (barTrack) {
      barTrack.setAttribute("aria-valuenow", String(Math.min(8, Number(horas.toFixed(1)))));
    }
    if (barLabel) {
      barLabel.textContent = nivelTexto;
      barLabel.classList.remove("is-high", "is-mid", "is-low");
      barLabel.classList.add(nivelClase);
    }

    const equipos = [`${upsState.camaras} cámaras`];
    if (upsState.incluirDvr) equipos.push("DVR/NVR");
    if (upsState.incluirRouter) equipos.push("Router Wi-Fi + Módem");
    const equiposTxt = equipos.join(" + ");

    if (specModelEl) {
      specModelEl.textContent = `${modeloCfg.nombre} (${modeloCfg.detalle})`;
    }
    if (specLoadEl) {
      specLoadEl.textContent = equiposTxt;
    }

    tipEl.textContent = generarConsejo(horas);

    const mensaje = [
      `Hola ${NEGOCIO_CONFIG.nombre}, usé su Calculadora de Autonomía UPS en la web:`,
      ``,
      `• Equipos a respaldar: ${equiposTxt}`,
      `• Consumo estimado: ~${wattsMostrados} W`,
      `• Respaldo seleccionado: ${modeloCfg.nombre} (${modeloCfg.detalle})`,
      `• Autonomía estimada: ${autonomiaTxt}`,
      ``,
      `Quisiera cotizar este respaldo eléctrico (en Suministro e Instalación, Financiamiento o Alquiler Mensual).`,
    ].join("\n");

    waBtn.href = construirEnlaceWhatsApp(mensaje);
  };

  const setCamarasUPS = (n) => {
    const clamped = Math.max(2, Math.min(16, Number(n) || 4));
    upsState.camaras = clamped;
    slider.value = String(clamped);
    actualizarCalculadoraUPS();
  };

  slider.addEventListener("input", (e) => setCamarasUPS(e.target.value));
  if (btnMinus) btnMinus.addEventListener("click", () => setCamarasUPS(upsState.camaras - 1));
  if (btnPlus) btnPlus.addEventListener("click", () => setCamarasUPS(upsState.camaras + 1));

  if (dvrCheckbox) {
    const syncDvr = () => {
      upsState.incluirDvr = dvrCheckbox.checked;
      const card = dvrCheckbox.closest(".ups-toggle-card");
      if (card) card.classList.toggle("is-checked", dvrCheckbox.checked);
      actualizarCalculadoraUPS();
    };
    dvrCheckbox.addEventListener("change", syncDvr);
  }

  if (routerCheckbox) {
    const syncRouter = () => {
      upsState.incluirRouter = routerCheckbox.checked;
      const card = routerCheckbox.closest(".ups-toggle-card");
      if (card) card.classList.toggle("is-checked", routerCheckbox.checked);
      actualizarCalculadoraUPS();
    };
    routerCheckbox.addEventListener("change", syncRouter);
  }

  modelBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.upsModel;
      if (!UPS_MODELOS[key]) return;
      upsState.modelo = key;
      modelBtns.forEach((other) => {
        const active = other === btn;
        other.classList.toggle("is-active", active);
        other.setAttribute("aria-pressed", String(active));
      });
      actualizarCalculadoraUPS();
    });
  });

  actualizarCalculadoraUPS();
}

function inicializarLaboratorioVisual() {
  const section = document.getElementById("laboratorio-visual");
  if (!section) return;

  const tabs = Array.from(section.querySelectorAll("[data-lab-tab]"));
  const panels = Array.from(section.querySelectorAll("[data-lab-panel]"));
  if (!tabs.length || !panels.length) return;

  const sincronizarSlidersActivos = (panel) => {
    if (!panel) return;
    panel.querySelectorAll(".ba-slider").forEach((slider) => {
      const range = slider.querySelector(".ba-range");
      if (!range) return;
      const clamped = Math.max(0, Math.min(100, Number(range.value) || 50));
      slider.style.setProperty("--ba-pos", `${clamped}%`);
    });
  };

  const activarTab = (key, moverFoco = false) => {
    tabs.forEach((tab) => {
      const activo = tab.dataset.labTab === key;
      tab.classList.toggle("is-active", activo);
      tab.setAttribute("aria-selected", String(activo));
      tab.tabIndex = activo ? 0 : -1;
      if (activo && moverFoco) {
        tab.focus();
      }
    });

    panels.forEach((panel) => {
      const activo = panel.dataset.labPanel === key;
      panel.hidden = !activo;
      panel.classList.toggle("is-active", activo);
      if (activo) {
        requestAnimationFrame(() => sincronizarSlidersActivos(panel));
      }
    });
  };

  tabs.forEach((tab, idx) => {
    tab.addEventListener("click", () => {
      activarTab(tab.dataset.labTab);
    });

    tab.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Home" && e.key !== "End") {
        return;
      }
      e.preventDefault();
      let nextIdx = idx;
      if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
      if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
      if (e.key === "Home") nextIdx = 0;
      if (e.key === "End") nextIdx = tabs.length - 1;
      activarTab(tabs[nextIdx].dataset.labTab, true);
    });
  });

  // Soportar enlaces directos por hash (#comparador-nocturno / #comparador-rack)
  const hash = (window.location.hash || "").toLowerCase();
  if (hash === "#comparador-rack") {
    activarTab("rack");
  } else {
    activarTab("nocturno");
  }
}

function inicializarMapaCaracas() {
  const section = document.getElementById("mapa-caracas");
  if (!section) return;

  const ZONAS_CARACAS = {
    chacao: {
      nombre: "Municipio Chacao",
      eta: "Visita en 24h",
      tiempo: "Visita técnica en 24h",
      resumen:
        "Alta cobertura en condominios, torres corporativas y oficinas con respuesta técnica rápida en sitio.",
      areas: ["Altamira", "Los Palos Grandes", "La Castellana", "El Rosal", "Bello Campo"],
      servicios: "Condominios, oficinas, CCTV IP y control de acceso",
    },
    baruta: {
      nombre: "Municipio Baruta",
      eta: "Visita en 24h",
      tiempo: "Visita técnica en 24h",
      resumen:
        "Cobertura diaria en urbanizaciones residenciales, locales comerciales y perímetros de alto tránsito.",
      areas: ["Las Mercedes", "El Cafetal", "Santa Paula", "Cumbres de Curumo", "Manzanares"],
      servicios: "Residencias, comercios, cámaras Full Color y cercos eléctricos",
    },
    hatillo: {
      nombre: "Municipio El Hatillo",
      eta: "Visita 24–48h",
      tiempo: "Visita programada 24–48h",
      resumen:
        "Atención especializada para quintas, conjuntos cerrados y soluciones perimetrales con respaldo eléctrico.",
      areas: ["La Lagunita", "Los Naranjos", "Alto Hatillo", "El Cigarral"],
      servicios: "Quintas, cámaras perimetrales, cercos y respaldo UPS",
    },
    sucre: {
      nombre: "Municipio Sucre",
      eta: "Visita en 24h",
      tiempo: "Visita técnica en 24h",
      resumen:
        "Despliegue técnico para galpones industriales, locales comerciales, edificios y estacionamientos.",
      areas: ["Los Dos Caminos", "El Marqués", "Sebucán", "Horizonte", "Boleíta"],
      servicios: "Galpones industriales, locales, edificios y enlaces punto a punto",
    },
    libertador: {
      nombre: "Municipio Libertador",
      eta: "Visita 24–48h",
      tiempo: "Visita técnica 24–48h",
      resumen:
        "Soporte técnico directo para comercios, consultorios médicos, oficinas y salas de monitoreo.",
      areas: ["La Florida", "Bello Monte", "Sabana Grande", "El Paraíso", "Montalbán"],
      servicios: "Comercios, consultorios, centros de monitoreo y alquiler mensual",
    },
  };

  const zoneNodes = Array.from(section.querySelectorAll("[data-map-zone]"));
  const pinNodes = Array.from(section.querySelectorAll("[data-map-pin]"));
  const chipBtns = Array.from(section.querySelectorAll("[data-map-zone-chip]"));

  const etaEl = document.getElementById("map-zone-eta");
  const titleEl = document.getElementById("map-zone-title");
  const summaryEl = document.getElementById("map-zone-summary");
  const areasEl = document.getElementById("map-zone-areas");
  const timeEl = document.getElementById("map-zone-time");
  const servicesEl = document.getElementById("map-zone-services");
  const inspectBtn = document.getElementById("btn-map-inspect");
  const detailCard = section.querySelector(".caracas-zone-card");

  let zonaActiva = "chacao";

  const seleccionarZona = (key, animar = true) => {
    const data = ZONAS_CARACAS[key];
    if (!data) return;
    zonaActiva = key;

    zoneNodes.forEach((node) => {
      const activo = node.dataset.mapZone === key;
      node.classList.toggle("is-active", activo);
      node.setAttribute("aria-pressed", String(activo));
    });

    pinNodes.forEach((pin) => {
      pin.classList.toggle("is-active", pin.dataset.mapPin === key);
    });

    chipBtns.forEach((chip) => {
      const activo = chip.dataset.mapZoneChip === key;
      chip.classList.toggle("is-active", activo);
      chip.setAttribute("aria-selected", String(activo));
    });

    if (etaEl) etaEl.textContent = data.eta;
    if (titleEl) titleEl.textContent = data.nombre;
    if (summaryEl) summaryEl.textContent = data.resumen;
    if (timeEl) timeEl.textContent = data.tiempo;
    if (servicesEl) servicesEl.textContent = data.servicios;

    if (areasEl) {
      areasEl.innerHTML = "";
      data.areas.forEach((area) => {
        const pill = document.createElement("span");
        pill.className = "caracas-area-pill";
        pill.textContent = area;
        areasEl.appendChild(pill);
      });
    }

    if (inspectBtn) {
      inspectBtn.textContent = `Solicitar inspección en ${data.nombre}`;
    }

    if (animar && detailCard) {
      detailCard.classList.remove("is-updating");
      void detailCard.offsetWidth;
      detailCard.classList.add("is-updating");
    }
  };

  zoneNodes.forEach((node) => {
    const key = node.dataset.mapZone;
    node.addEventListener("click", () => seleccionarZona(key));
    node.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        seleccionarZona(key);
      }
    });
  });

  chipBtns.forEach((chip) => {
    chip.addEventListener("click", () => {
      seleccionarZona(chip.dataset.mapZoneChip);
    });
  });

  if (inspectBtn) {
    inspectBtn.addEventListener("click", () => {
      const data = ZONAS_CARACAS[zonaActiva] || ZONAS_CARACAS.chacao;
      const zonaInput = document.getElementById("insp-zona");
      const nombreInput = document.getElementById("insp-nombre");
      const targetSection = document.getElementById("inspeccion");

      if (zonaInput) {
        zonaInput.value = data.nombre;
        zonaInput.dispatchEvent(new Event("input", { bubbles: true }));
        zonaInput.classList.remove("is-autofilled");
        void zonaInput.offsetWidth;
        zonaInput.classList.add("is-autofilled");
        setTimeout(() => zonaInput.classList.remove("is-autofilled"), 1800);
      }

      if (targetSection) {
        targetSection.scrollIntoView({ behavior: "smooth", block: "start" });
      }

      if (nombreInput && !nombreInput.value.trim()) {
        setTimeout(() => {
          nombreInput.focus({ preventScroll: true });
        }, 450);
      }
    });
  }

  seleccionarZona("chacao", false);
}

document.addEventListener("DOMContentLoaded", () => {
  inicializarTema();
  inicializarCookiesYAnalitica();
  inicializarMenuMovil();
  inicializarPaquetes();
  inicializarAsistente();
  inicializarCotizador();
  inicializarCalculadoraUPS();
  inicializarGaleria();
  inicializarAntesDespues();
  inicializarLaboratorioVisual();
  inicializarMapaCaracas();
  inicializarFormularioInspeccion();
  inicializarAnimaciones();
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      // Ignorar si el navegador o entorno no permite registrar el Service Worker
    });
  });
}
