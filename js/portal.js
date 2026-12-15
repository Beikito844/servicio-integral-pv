/**
 * Servicio Integral PV C.A. — Lógica de Autenticación, Portal de Cliente y Panel Admin
 * Funciona con Supabase (Auth + PostgreSQL + RLS) e incluye Modo Demo mientras se configuran las claves.
 */

const portalState = {
  demoMode: null, // null | "cliente" | "admin"
  user: null,
  profile: null,
  logoDataUrl: null,
  clientInstallations: [],
  adminFiltered: { quotes: [], installations: [], tickets: [] },
  adminQuoteFilter: "todas", // "todas" | "pendiente" | "contactado" | "cerrado" | "descartado"
  adminInstView: "todas", // "todas" | "alertas" | "mensualidades"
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
      notas: "[15/06/2026] Instalación inicial completada y validada",
      monto_mensual: 185,
      dia_cobro: 5,
      ultimo_pago: null,
      estado_pago: null,
    },
    {
      id: 202,
      cliente_nombre: "Inversiones Los Palos Grandes C.A.",
      cliente_telefono: "0412-555-3410",
      client_email: "operaciones@lospalosgrandes.demo",
      direccion_zona: "Los Palos Grandes, Caracas",
      modalidad: "Financiamiento",
      equipos_resumen: "4 Cámaras IP ColorVu 4MP + NVR 4CH + Disco 2TB + Control de Acceso",
      seriales: "NVR-DS7604-4120 · CAM-01 al 04",
      fecha_instalacion: "2026-10-10",
      garantia_hasta: "2027-10-10",
      proximo_mantenimiento: "2027-04-10",
      estado: "activa",
      notas: "[10/10/2026] Entrega de sistema y configuración de app móvil",
      monto_mensual: 120,
      dia_cobro: 20,
      ultimo_pago: new Date().toISOString().slice(0, 10),
      estado_pago: "al_dia",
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

function formatearCodigoServicio(id) {
  const digits = String(id ?? "0").replace(/\D/g, "") || "0";
  return `SIPV-${digits.padStart(3, "0")}`;
}

function limpiarTextoPdf(str) {
  return String(str ?? "")
    .replace(/[–—]/g, "-")
    .replace(/[•]/g, "·")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatoEstadoTexto(estado) {
  const mapa = {
    activa: "Activa",
    mantenimiento_pendiente: "Mantenimiento pendiente",
    pausada: "Pausada",
    inactiva: "Inactiva",
    pendiente: "Pendiente",
    contactado: "En seguimiento",
    cerrado: "Aceptado",
    descartado: "Descartado",
    abierta: "Abierta",
    en_proceso: "En proceso",
    resuelta: "Resuelta",
    al_dia: "Cuota al día",
    por_vencer: "Cuota por vencer",
    vencida: "Cuota vencida",
  };
  if (mapa[estado]) return mapa[estado];
  const limpio = String(estado || "Activa").replace(/_/g, " ");
  return limpio.charAt(0).toUpperCase() + limpio.slice(1);
}

function obtenerHoyISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function obtenerFechaDDMMYYYY(date = new Date()) {
  const dd = String(date.getDate()).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const yyyy = date.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function obtenerMesActualEs() {
  const txt = new Date().toLocaleDateString("es-VE", { month: "long", year: "numeric" });
  return txt.replace(/\s+de\s+/i, " ");
}

function formatearMontoUSD(valor, decimalesFijos = false) {
  const n = Number(valor) || 0;
  if (decimalesFijos) {
    return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return Number.isInteger(n)
    ? n.toLocaleString("en-US")
    : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function esInstalacionMensual(inst) {
  const mod = String(inst?.modalidad || "").toLowerCase();
  return mod.includes("alquiler") || mod.includes("financ");
}

function calcularEstadoPago(inst) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();
  const todayDay = now.getDate();
  const diaCobroRaw = Number(inst?.dia_cobro);
  const diaCobro =
    Number.isFinite(diaCobroRaw) && diaCobroRaw >= 1 && diaCobroRaw <= 31 ? Math.round(diaCobroRaw) : 5;

  const ultimoPago = inst?.ultimo_pago;
  if (ultimoPago) {
    const parsed = new Date(String(ultimoPago).length === 10 ? `${ultimoPago}T12:00:00` : ultimoPago);
    if (
      !Number.isNaN(parsed.getTime()) &&
      parsed.getFullYear() === currentYear &&
      parsed.getMonth() === currentMonth
    ) {
      return { code: "al_dia", label: "Cuota al día", tone: "emerald", paidThisMonth: true, diaCobro };
    }
  }

  const estadoManual = String(inst?.estado_pago || "").trim().toLowerCase();
  if (estadoManual === "vencida") {
    return { code: "vencida", label: "Cuota vencida", tone: "red", paidThisMonth: false, diaCobro };
  }
  if (todayDay > diaCobro) {
    return { code: "vencida", label: "Cuota vencida", tone: "red", paidThisMonth: false, diaCobro };
  }
  if (estadoManual === "por_vencer" || diaCobro - todayDay <= 5) {
    return { code: "por_vencer", label: "Cuota por vencer", tone: "amber", paidThisMonth: false, diaCobro };
  }
  return { code: "al_dia", label: "Al día", tone: "emerald", paidThisMonth: false, diaCobro };
}

function esErrorColumnaPagoFaltante(error) {
  if (!error) return false;
  const code = String(error.code || "").toUpperCase();
  const msg = String(error.message || error.details || "").toLowerCase();
  if (code === "42703" || code === "PGRST204") return true;
  return (
    msg.includes("monto_mensual") ||
    msg.includes("dia_cobro") ||
    msg.includes("ultimo_pago") ||
    msg.includes("estado_pago") ||
    (msg.includes("column") && (msg.includes("does not exist") || msg.includes("schema cache")))
  );
}

let instNoticeTimer = null;
function mostrarAvisoInstalaciones(texto, tipo = "info") {
  const el = document.getElementById("admin-inst-notice");
  if (!el) return;
  mostrarAlerta(el, texto, tipo);
  if (instNoticeTimer) clearTimeout(instNoticeTimer);
  instNoticeTimer = setTimeout(() => {
    ocultarAlerta(el);
    instNoticeTimer = null;
  }, 7000);
}

function normalizarZonaCaracas(raw) {
  const cleaned = String(raw || "")
    .trim()
    .replace(/,\s*caracas\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return null;
  const key = cleaned
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  const label =
    cleaned === cleaned.toLowerCase()
      ? cleaned.replace(/\b\w/g, (c) => c.toUpperCase())
      : cleaned;
  return { key, label };
}

function obtenerEstiloEstadoExcel(estadoTexto) {
  const norm = String(estadoTexto || "").toLowerCase();
  if (norm.includes("aceptad") || norm.includes("cerrad") || norm.includes("activ") || norm.includes("resuelt")) {
    return { bg: "DCFCE7", fg: "166534" }; // Verde esmeralda
  }
  if (norm.includes("seguimiento") || norm.includes("contactad") || norm.includes("proceso")) {
    return { bg: "DBEAFE", fg: "1E40AF" }; // Azul cielo
  }
  if (norm.includes("pendiente") || norm.includes("abiert")) {
    return { bg: "FEF3C7", fg: "92400E" }; // Ámbar alerta
  }
  return { bg: "E2E8F0", fg: "475569" }; // Gris descartado/neutro
}

function exportarExcel(filename, headers, rows, sheetName = "Datos", sections = []) {
  // 1. Archivo Excel nativo (.xlsx) con diseño corporativo de secciones a color, bordes, cebra y semáforo de estados
  if (typeof window.XLSX !== "undefined") {
    const colCount = headers.length;
    const hasSections = Array.isArray(sections) && sections.length > 0;
    const headerRowIdx = hasSections ? 3 : 2;
    const dataStartRow = headerRowIdx + 1;

    const hoyTexto = new Date().toLocaleDateString("es-VE", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
    const tituloReporte = `SERVICIO INTEGRAL PV C.A. — ${sheetName.toUpperCase()}`;
    const subtituloReporte = `Generado el ${hoyTexto}  ·  Registros: ${rows.length}  ·  Seguridad Electrónica · Caracas, Venezuela`;

    const bordeFino = {
      top: { style: "thin", color: { rgb: "CBD5E1" } },
      bottom: { style: "thin", color: { rgb: "CBD5E1" } },
      left: { style: "thin", color: { rgb: "CBD5E1" } },
      right: { style: "thin", color: { rgb: "CBD5E1" } },
    };

    const ws = {};
    const encode = window.XLSX.utils.encode_cell;
    const merges = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: colCount - 1 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: colCount - 1 } },
    ];

    // Mapa de estilo de columna por sección (para pintar cada bloque de encabezados con su color)
    const colSectionStyle = new Array(colCount).fill(null);

    // Fila 0: Banner corporativo azul marino
    for (let c = 0; c < colCount; c += 1) {
      ws[encode({ r: 0, c })] = {
        v: c === 0 ? tituloReporte : "",
        t: "s",
        s: {
          font: { name: "Calibri", sz: 13, bold: true, color: { rgb: "FFFFFF" } },
          fill: { patternType: "solid", fgColor: { rgb: "0B1B32" } },
          alignment: { horizontal: "left", vertical: "center" },
        },
      };
    }

    // Fila 1: Franja informativa gris azulado suave
    for (let c = 0; c < colCount; c += 1) {
      ws[encode({ r: 1, c })] = {
        v: c === 0 ? subtituloReporte : "",
        t: "s",
        s: {
          font: { name: "Calibri", sz: 9.5, italic: true, color: { rgb: "1E3A8A" } },
          fill: { patternType: "solid", fgColor: { rgb: "F1F5F9" } },
          alignment: { horizontal: "left", vertical: "center" },
          border: { bottom: { style: "thin", color: { rgb: "CBD5E1" } } },
        },
      };
    }

    // Fila 2 (opcional): Barra de secciones agrupadas a color
    if (hasSections) {
      sections.forEach((sec) => {
        const startC = Math.max(0, sec.start);
        const endC = Math.min(colCount - 1, sec.end);
        if (startC > endC) return;
        merges.push({ s: { r: 2, c: startC }, e: { r: 2, c: endC } });
        for (let c = startC; c <= endC; c += 1) {
          colSectionStyle[c] = sec;
          ws[encode({ r: 2, c })] = {
            v: c === startC ? String(sec.title || "").toUpperCase() : "",
            t: "s",
            s: {
              font: { name: "Calibri", sz: 10, bold: true, color: { rgb: "FFFFFF" } },
              fill: { patternType: "solid", fgColor: { rgb: sec.bannerBg || "1D4ED8" } },
              alignment: { horizontal: "center", vertical: "center" },
              border: {
                top: { style: "thin", color: { rgb: "0B1B32" } },
                bottom: { style: "thin", color: { rgb: "FFFFFF" } },
                left: { style: "medium", color: { rgb: "FFFFFF" } },
                right: { style: "medium", color: { rgb: "FFFFFF" } },
              },
            },
          };
        }
      });
    }

    // Fila de encabezados de columnas (combinados con el tono suave de cada sección)
    headers.forEach((h, c) => {
      const sec = colSectionStyle[c];
      const hdrBg = sec ? sec.subBg || "DBEAFE" : "1D4ED8";
      const hdrFg = sec ? sec.subFg || "1E3A8A" : "FFFFFF";
      const hdrBottom = sec ? sec.bannerBg || "1D4ED8" : "0B1B32";
      ws[encode({ r: headerRowIdx, c })] = {
        v: String(h ?? ""),
        t: "s",
        s: {
          font: { name: "Calibri", sz: 10.5, bold: true, color: { rgb: hdrFg } },
          fill: { patternType: "solid", fgColor: { rgb: hdrBg } },
          alignment: { horizontal: "center", vertical: "center", wrapText: true },
          border: {
            top: { style: "thin", color: { rgb: "CBD5E1" } },
            bottom: { style: "medium", color: { rgb: hdrBottom } },
            left: { style: "thin", color: { rgb: "CBD5E1" } },
            right: { style: "thin", color: { rgb: "CBD5E1" } },
          },
        },
      };
    });

    // Filas de datos con cebra suave, formato USD y semáforo en columna Estado
    const estadoColIdx = headers.findIndex((h) => String(h).toLowerCase() === "estado");
    const codigoColIdx = headers.findIndex((h) => ["id", "código"].includes(String(h).toLowerCase()));
    const usdColIndices = new Set(
      headers.map((h, idx) => (String(h).toLowerCase().includes("usd") ? idx : -1)).filter((i) => i >= 0)
    );
    const centerColIndices = new Set(
      headers
        .map((h, idx) =>
          ["id", "código", "fecha", "cámaras", "disco (tb)", "estado", "fecha instalación", "garantía hasta", "próximo mantenimiento"].includes(
            String(h).toLowerCase()
          )
            ? idx
            : -1
        )
        .filter((i) => i >= 0)
    );

    const usdTotals = {};
    usdColIndices.forEach((idx) => {
      usdTotals[idx] = 0;
    });

    rows.forEach((fila, rowIdx) => {
      const r = dataStartRow + rowIdx;
      const zebraBg = rowIdx % 2 === 0 ? "FFFFFF" : "F8FAFC";

      fila.forEach((valor, c) => {
        const isUsd = usdColIndices.has(c) && valor !== "" && !Number.isNaN(Number(valor));
        const isEstado = c === estadoColIdx;
        const isCodigo = c === codigoColIdx;

        if (isUsd) {
          usdTotals[c] += Number(valor);
        }

        let cellFill = { patternType: "solid", fgColor: { rgb: zebraBg } };
        let cellFont = { name: "Calibri", sz: 10, color: { rgb: "0F172A" } };
        let cellAlign = {
          horizontal: centerColIndices.has(c) ? "center" : "left",
          vertical: "center",
          wrapText: true,
        };

        if (isEstado) {
          const badge = obtenerEstiloEstadoExcel(valor);
          cellFill = { patternType: "solid", fgColor: { rgb: badge.bg } };
          cellFont = { name: "Calibri", sz: 10, bold: true, color: { rgb: badge.fg } };
          cellAlign.horizontal = "center";
        } else if (isCodigo) {
          cellFont = { name: "Calibri", sz: 10, bold: true, color: { rgb: "1E3A8A" } };
        } else if (isUsd) {
          cellFont = { name: "Calibri", sz: 10, bold: true, color: { rgb: "0F766E" } };
          cellAlign.horizontal = "right";
        }

        const cellObj = {
          v: isUsd ? Number(valor) : String(valor ?? ""),
          t: isUsd ? "n" : "s",
          s: {
            font: cellFont,
            fill: cellFill,
            alignment: cellAlign,
            border: bordeFino,
          },
        };
        if (isUsd) {
          cellObj.z = '"$"#,##0';
          cellObj.s.numFmt = '"$"#,##0';
        }
        ws[encode({ r, c })] = cellObj;
      });
    });

    // Fila de resumen inferior (incluye totales USD automáticos cuando aplica)
    const footerRow = dataStartRow + rows.length;
    const firstUsdCol = usdColIndices.size > 0 ? Math.min(...usdColIndices) : -1;
    const footerLabelEnd = firstUsdCol > 0 ? firstUsdCol - 1 : colCount - 1;
    merges.push({ s: { r: footerRow, c: 0 }, e: { r: footerRow, c: footerLabelEnd } });

    for (let c = 0; c < colCount; c += 1) {
      const isUsdTotalCol = usdColIndices.has(c);
      const footerCell = {
        v: isUsdTotalCol
          ? usdTotals[c]
          : c === 0
            ? `Total de registros en este reporte: ${rows.length}`
            : "",
        t: isUsdTotalCol ? "n" : "s",
        s: {
          font: {
            name: "Calibri",
            sz: 10,
            bold: true,
            color: { rgb: isUsdTotalCol ? "0F766E" : "1E3A8A" },
          },
          fill: { patternType: "solid", fgColor: { rgb: isUsdTotalCol ? "CCFBF1" : "EFF6FF" } },
          alignment: { horizontal: isUsdTotalCol ? "right" : "left", vertical: "center" },
          border: {
            top: { style: "medium", color: { rgb: "2563EB" } },
            bottom: { style: "thin", color: { rgb: "93C5FD" } },
            left: { style: "thin", color: { rgb: "CBD5E1" } },
            right: { style: "thin", color: { rgb: "CBD5E1" } },
          },
        },
      };
      if (isUsdTotalCol) {
        footerCell.z = '"$"#,##0';
        footerCell.s.numFmt = '"$"#,##0';
      }
      ws[encode({ r: footerRow, c })] = footerCell;
    }

    // Rango de hoja, celdas combinadas, alturas de fila, anchos de columna y autofiltro
    ws["!ref"] = window.XLSX.utils.encode_range({
      s: { r: 0, c: 0 },
      e: { r: footerRow, c: colCount - 1 },
    });
    ws["!merges"] = merges;
    ws["!rows"] = [
      { hpt: 30 }, // Banner corporativo
      { hpt: 20 }, // Subtítulo
      ...(hasSections ? [{ hpt: 22 }] : []), // Barra de secciones a color
      { hpt: 26 }, // Encabezados de columna
      ...rows.map(() => ({ hpt: 22 })),
      { hpt: 24 }, // Pie resumen
    ];
    ws["!cols"] = headers.map((header, colIdx) => {
      let maxLen = String(header ?? "").length;
      rows.forEach((fila) => {
        const len = String(fila[colIdx] ?? "").length;
        if (len > maxLen) maxLen = len;
      });
      if (usdColIndices.has(colIdx)) {
        maxLen = Math.max(maxLen, String(usdTotals[colIdx] || 0).length + 4);
      }
      return { wch: Math.min(Math.max(maxLen + 4, 12), 44) };
    });
    ws["!autofilter"] = {
      ref: window.XLSX.utils.encode_range({
        s: { r: headerRowIdx, c: 0 },
        e: { r: Math.max(headerRowIdx, dataStartRow + rows.length - 1), c: colCount - 1 },
      }),
    };

    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
    const xlsxName = filename.replace(/\.csv$/i, ".xlsx");
    window.XLSX.writeFile(wb, xlsxName);
    return;
  }

  // 2. Respaldo sin conexión: CSV separado por punto y coma (estándar Excel en español / Venezuela)
  const escaparCelda = (valor) => {
    const texto = String(valor ?? "").replace(/\r\n/g, " ").replace(/[\r\n]/g, " ");
    return `"${texto.replace(/"/g, '""')}"`;
  };
  const lineas = [
    "sep=;",
    headers.map(escaparCelda).join(";"),
    ...rows.map((fila) => fila.map(escaparCelda).join(";")),
  ];
  const csvContent = `\uFEFF${lineas.join("\r\n")}`;
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = filename.replace(/\.xlsx$/i, ".csv");
  enlace.style.display = "none";
  document.body.appendChild(enlace);
  enlace.click();
  document.body.removeChild(enlace);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function cargarLogoDataUrl(src = "assets/logo.png") {
  if (portalState.logoDataUrl) return Promise.resolve(portalState.logoDataUrl);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const timer = setTimeout(() => finish(null), 3000);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      clearTimeout(timer);
      try {
        const size = 256;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, size, size);
        const dataUrl = canvas.toDataURL("image/png");
        portalState.logoDataUrl = dataUrl;
        finish(dataUrl);
      } catch {
        finish(null);
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      finish(null);
    };
    img.src = src;
  });
}

async function generarCertificadoPDF(inst, triggerBtn = null) {
  if (!inst) return;
  const jsPDFCtor = window.jspdf && window.jspdf.jsPDF;
  const labelSpan = triggerBtn ? triggerBtn.querySelector("span") : null;
  const originalLabel = labelSpan ? labelSpan.textContent : "";

  if (!jsPDFCtor) {
    if (labelSpan) {
      labelSpan.textContent = "PDF no disponible";
      setTimeout(() => {
        labelSpan.textContent = originalLabel || "Certificado PDF";
      }, 2200);
    }
    return;
  }

  if (triggerBtn) triggerBtn.disabled = true;
  if (labelSpan) labelSpan.textContent = "Generando PDF...";

  try {
    const logoDataUrl = await cargarLogoDataUrl("assets/logo.png");
    const doc = new jsPDFCtor({ orientation: "portrait", unit: "mm", format: "a4" });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const marginX = 15;
    const contentW = pageW - marginX * 2;
    const codigo = formatearCodigoServicio(inst.id);
    const fechaEmision = limpiarTextoPdf(formatoFecha(new Date().toISOString())).replace(/\./g, "");

    // Paleta corporativa Servicio Integral PV C.A.
    const NAVY = [11, 27, 50];
    const NAVY_MID = [19, 41, 75];
    const BLUE = [18, 70, 166];
    const BLUE_BG = [239, 244, 255];
    const RED = [200, 30, 43];
    const GREEN = [21, 128, 61];
    const INK_900 = [15, 23, 42];
    const INK_700 = [51, 65, 85];
    const INK_500 = [100, 116, 139];
    const BORDER = [203, 213, 225];
    const SUBTLE = [248, 250, 252];

    // 1. Encabezado corporativo
    doc.setFillColor(...NAVY);
    doc.rect(0, 0, pageW, 43, "F");
    doc.setFillColor(...RED);
    doc.rect(0, 43, pageW, 1.8, "F");

    // Logo oficial sobre medallón blanco (con respaldo seguro)
    const logoCx = 27;
    const logoCy = 21.5;
    doc.setFillColor(255, 255, 255);
    doc.circle(logoCx, logoCy, 13.5, "F");
    if (logoDataUrl) {
      doc.addImage(logoDataUrl, "PNG", logoCx - 12, logoCy - 12, 24, 24);
    } else {
      doc.setDrawColor(...BLUE);
      doc.setLineWidth(0.8);
      doc.circle(logoCx, logoCy, 11.5, "S");
      doc.setTextColor(...NAVY);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.text("SIPV", logoCx, logoCy + 1.5, { align: "center" });
    }

    // Título institucional
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.text("SERVICIO INTEGRAL PV C.A.", 46, 16.5);

    doc.setTextColor(186, 230, 253);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.text("Certificado de Instalación y Garantía Técnica", 46, 24);

    doc.setTextColor(203, 213, 225);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    doc.text("Seguridad Electrónica · Videovigilancia CCTV · Control de Acceso · Caracas", 46, 30.5);

    // Caja de código de servicio (derecha del header)
    const badgeW = 44;
    const badgeX = pageW - marginX - badgeW;
    doc.setFillColor(19, 41, 75);
    doc.setDrawColor(56, 189, 248);
    doc.setLineWidth(0.35);
    doc.roundedRect(badgeX, 9.5, badgeW, 24, 2.5, 2.5, "FD");

    doc.setTextColor(148, 163, 184);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.8);
    doc.text("CÓDIGO DE SERVICIO", badgeX + badgeW / 2, 15, { align: "center" });

    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13.5);
    doc.text(codigo, badgeX + badgeW / 2, 23.2, { align: "center" });

    doc.setTextColor(186, 230, 253);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.text(`Emitido: ${fechaEmision}`, badgeX + badgeW / 2, 29.8, { align: "center" });

    let y = 53;

    // Helper para encabezados de sección
    const drawSectionTitle = (numero, titulo) => {
      doc.setFillColor(...BLUE);
      doc.rect(marginX, y - 3.6, 2.4, 4.8, "F");
      doc.setTextColor(...NAVY);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10.5);
      doc.text(`${numero}. ${titulo}`, marginX + 5, y);
      y += 4;
    };

    // 2. Datos del Cliente y Servicio
    drawSectionTitle("1", "DATOS DEL CLIENTE Y SERVICIO");
    const boxY = y;
    const clienteNombre = limpiarTextoPdf(inst.cliente_nombre || "Cliente registrado");
    const zona = limpiarTextoPdf(inst.direccion_zona || "Caracas, Venezuela");
    const telefono = limpiarTextoPdf(inst.cliente_telefono || "No registrado");
    const modalidad = limpiarTextoPdf(inst.modalidad || "Suministro e Instalación");
    const estadoTxt = limpiarTextoPdf(formatoEstadoTexto(inst.estado));
    const correoTxt = limpiarTextoPdf(inst.client_email || "Vinculado en archivo técnico");

    const clientNameLines = doc.splitTextToSize(clienteNombre, 82);
    const zonaLines = doc.splitTextToSize(zona, 82);
    const row1H = Math.max(clientNameLines.length, zonaLines.length) * 4.5 + 7;
    const boxH = row1H + 28;

    doc.setFillColor(...SUBTLE);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.3);
    doc.roundedRect(marginX, boxY, contentW, boxH, 3, 3, "FD");

    const col1X = marginX + 6;
    const col2X = marginX + contentW / 2 + 4;
    let cy = boxY + 6.5;

    const drawField = (x, label, valueLines, isHighlight = false) => {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.2);
      doc.setTextColor(...INK_500);
      doc.text(label.toUpperCase(), x, cy);
      doc.setFont("helvetica", isHighlight ? "bold" : "normal");
      doc.setFontSize(9.5);
      if (isHighlight) doc.setTextColor(...GREEN);
      else doc.setTextColor(...INK_900);
      doc.text(valueLines, x, cy + 4.8);
    };

    drawField(col1X, "Cliente / Condominio", clientNameLines);
    drawField(col2X, "Zona / Ubicación", zonaLines);
    cy += row1H;

    doc.setDrawColor(226, 232, 240);
    doc.line(marginX + 5, cy - 3.5, marginX + contentW - 5, cy - 3.5);

    drawField(col1X, "Teléfono / WhatsApp", telefono);
    drawField(col2X, "Modalidad del Servicio", modalidad);
    cy += 13.5;

    drawField(col1X, "Estado del Sistema", estadoTxt, inst.estado === "activa");
    drawField(col2X, "Correo del Titular", correoTxt);

    y = boxY + boxH + 10;

    // 3. Equipos Instalados y Registro de Seriales
    drawSectionTitle("2", "EQUIPOS INSTALADOS Y REGISTRO DE SERIALES");

    const eqText = limpiarTextoPdf(inst.equipos_resumen || "Sistema de seguridad electrónica instalado");
    const serText = limpiarTextoPdf(inst.seriales || "Verificados en acta técnica de instalación");
    const labelColW = 46;
    const valColW = contentW - labelColW - 8;

    const eqLines = doc.splitTextToSize(eqText, valColW);
    const serLines = doc.splitTextToSize(serText, valColW);

    const headerH = 8;
    const eqRowH = Math.max(12, eqLines.length * 4.8 + 6);
    const serRowH = Math.max(12, serLines.length * 4.8 + 6);

    // Cabecera tabla
    doc.setFillColor(...NAVY_MID);
    doc.roundedRect(marginX, y, contentW, headerH, 2, 2, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.8);
    doc.text("CONCEPTO", marginX + 5, y + 5.3);
    doc.text("ESPECIFICACIÓN TÉCNICA", marginX + labelColW + 4, y + 5.3);
    y += headerH;

    // Fila 1: Equipos
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.3);
    doc.rect(marginX, y, contentW, eqRowH, "FD");
    doc.line(marginX + labelColW, y, marginX + labelColW, y + eqRowH);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.8);
    doc.setTextColor(...NAVY);
    doc.text("Equipos instalados", marginX + 5, y + 6.5);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.2);
    doc.setTextColor(...INK_900);
    doc.text(eqLines, marginX + labelColW + 4, y + 6.5);
    y += eqRowH;

    // Fila 2: Seriales
    doc.setFillColor(...SUBTLE);
    doc.rect(marginX, y, contentW, serRowH, "FD");
    doc.line(marginX + labelColW, y, marginX + labelColW, y + serRowH);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.8);
    doc.setTextColor(...NAVY);
    doc.text("Seriales registrados", marginX + 5, y + 6.5);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.2);
    doc.setTextColor(...INK_700);
    doc.text(serLines, marginX + labelColW + 4, y + 6.5);
    y += serRowH + 10;

    // 4. Fechas Oficiales de Vigencia (Highlight Box)
    drawSectionTitle("3", "VIGENCIA DE GARANTÍA Y MANTENIMIENTO PREVENTIVO");

    const datesBoxH = 24;
    doc.setFillColor(...BLUE_BG);
    doc.setDrawColor(...BLUE);
    doc.setLineWidth(0.45);
    doc.roundedRect(marginX, y, contentW, datesBoxH, 3, 3, "FD");

    const fechaInstTxt = limpiarTextoPdf(formatoFecha(inst.fecha_instalacion)).replace(/\./g, "");
    const garantiaTxt = limpiarTextoPdf(formatoFecha(inst.garantia_hasta)).replace(/\./g, "");
    const mantTxt = limpiarTextoPdf(formatoFecha(inst.proximo_mantenimiento)).replace(/\./g, "");

    const thirdW = contentW / 3;
    const dateCols = [
      { label: "FECHA DE INSTALACIÓN", value: fechaInstTxt, color: INK_900 },
      { label: "GARANTÍA VIGENTE HASTA", value: garantiaTxt, color: BLUE },
      { label: "PRÓXIMO MANTENIMIENTO", value: mantTxt, color: NAVY },
    ];

    dateCols.forEach((col, idx) => {
      const cx = marginX + thirdW * idx + thirdW / 2;
      if (idx > 0) {
        doc.setDrawColor(191, 219, 254);
        doc.setLineWidth(0.35);
        doc.line(marginX + thirdW * idx, y + 4.5, marginX + thirdW * idx, y + datesBoxH - 4.5);
      }
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.2);
      doc.setTextColor(...INK_500);
      doc.text(col.label, cx, y + 8.5, { align: "center" });

      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.setTextColor(...col.color);
      doc.text(col.value, cx, y + 17, { align: "center" });
    });

    y += datesBoxH + 10;

    // 5. Condiciones de Garantía Técnica
    drawSectionTitle("4", "CONDICIONES DE GARANTÍA TÉCNICA");

    const condiciones = [
      "1. Este certificado respalda los equipos suministrados e instalados bajo proyecto por Servicio Integral PV C.A., incluyendo la mano de obra de montaje y configuración inicial del sistema.",
      "2. La garantía técnica cubre defectos de fabricación y fallas operativas bajo condiciones normales de uso durante el período de vigencia indicado en el presente documento.",
      "3. Para mantener la vigencia de la garantía, el sistema debe operar con protección eléctrica adecuada (UPS/regulador) y no presentar intervención o manipulación por personal técnico no autorizado.",
      "4. Se recomienda cumplir con el mantenimiento preventivo programado para preservar el rendimiento óptimo de cámaras, grabador, disco duro y respaldo eléctrico.",
      "5. Puede consultar y verificar el estado de este certificado ingresando el código de servicio indicado en el encabezado en el portal oficial de Servicio Integral PV C.A.",
    ];

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.4);
    doc.setTextColor(...INK_700);
    condiciones.forEach((nota) => {
      const lines = doc.splitTextToSize(nota, contentW - 4);
      doc.text(lines, marginX + 2, y + 2);
      y += lines.length * 4.1 + 2;
    });

    // 6. Firmas y Conformidad
    const footY = pageH - 17;
    const sigY = Math.min(Math.max(y + 12, 248), footY - 16);
    const sigW = 68;
    const leftSigX = marginX + 10;
    const rightSigX = pageW - marginX - 10 - sigW;

    doc.setDrawColor(...INK_500);
    doc.setLineWidth(0.35);
    doc.line(leftSigX, sigY, leftSigX + sigW, sigY);
    doc.line(rightSigX, sigY, rightSigX + sigW, sigY);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.6);
    doc.setTextColor(...NAVY);
    doc.text("Por Servicio Integral PV C.A.", leftSigX + sigW / 2, sigY + 5, { align: "center" });
    doc.text("Conforme del Cliente", rightSigX + sigW / 2, sigY + 5, { align: "center" });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    doc.setTextColor(...INK_500);
    doc.text("Dirección Técnica", leftSigX + sigW / 2, sigY + 9.5, { align: "center" });
    const clienteFirma =
      clienteNombre.length > 34 ? `${clienteNombre.slice(0, 31)}...` : clienteNombre;
    doc.text(clienteFirma, rightSigX + sigW / 2, sigY + 9.5, { align: "center" });

    // 7. Pie de página institucional
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.3);
    doc.line(marginX, footY, pageW - marginX, footY);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.2);
    doc.setTextColor(...NAVY);
    doc.text(
      "Servicio Integral PV C.A. · Caracas, Venezuela · WhatsApp: +58 414-118-4141 · Instagram: @serviciointegralpv_ccs",
      pageW / 2,
      footY + 5.5,
      { align: "center" }
    );

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(...INK_500);
    doc.text(
      `Documento técnico digital emitido por el Portal de Gestión · Código de verificación: ${codigo}`,
      pageW / 2,
      footY + 10.2,
      { align: "center" }
    );

    doc.save(`Certificado-Garantia-${codigo}.pdf`);
  } finally {
    if (triggerBtn) triggerBtn.disabled = false;
    if (labelSpan) labelSpan.textContent = originalLabel || "Certificado PDF";
  }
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

const PDF_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>';

/* =========================================================================
   Renderizado de Listas (Cliente y Admin)
   ========================================================================= */
function renderInstalacionesCliente(lista) {
  portalState.clientInstallations = lista;
  const container = document.getElementById("client-installations-list");
  document.getElementById("client-inst-count").textContent = String(lista.length);

  if (!lista.length) {
    container.innerHTML =
      '<p class="portal-empty">Aún no tienes instalaciones registradas con tu correo. Si ya eres cliente, avísanos por WhatsApp para vincular tu sistema.</p>';
    return;
  }

  container.innerHTML = lista
    .map((item) => {
      const codigo = formatearCodigoServicio(item.id);
      return `
      <article class="portal-item-card">
        <div class="portal-item-top">
          <div class="admin-item-heading">
            <div class="admin-title-row">
              <span class="code-chip">${escapeHtml(codigo)}</span>
              <strong>${escapeHtml(item.equipos_resumen)}</strong>
            </div>
          </div>
          <span class="status-pill status-${escapeHtml(item.estado)}">${escapeHtml(item.estado.replace("_", " "))}</span>
        </div>
        <p class="portal-item-meta">${escapeHtml(item.modalidad)} · ${escapeHtml(item.direccion_zona)}</p>
        ${item.seriales ? `<p class="portal-item-detail"><strong>Seriales:</strong> ${escapeHtml(item.seriales)}</p>` : ""}
        <div class="portal-item-dates">
          <span>Instalado: <strong>${formatoFecha(item.fecha_instalacion)}</strong></span>
          <span>Garantía: <strong>${formatoFecha(item.garantia_hasta)}</strong></span>
          <span>Próx. Mant.: <strong>${formatoFecha(item.proximo_mantenimiento)}</strong></span>
        </div>
        <div class="portal-item-actions">
          <button type="button" class="btn btn-sm btn-pill btn-cert-pdf" data-cert-id="${escapeHtml(item.id)}">
            ${PDF_ICON_SVG}
            <span>Certificado PDF</span>
          </button>
        </div>
      </article>
    `;
    })
    .join("");

  container.querySelectorAll("[data-cert-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = lista.find((x) => String(x.id) === String(btn.dataset.certId));
      if (target) generarCertificadoPDF(target, btn);
    });
  });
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

const TRASH_ICON_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>';

const SHIELD_CHECK_ICON_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/></svg>';

const CHECK_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';

const EDIT_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>';

function actualizarBloqueoScrollModales() {
  const overlays = [
    document.getElementById("admin-confirm-modal"),
    document.getElementById("admin-edit-inst-modal"),
    document.getElementById("admin-pdf-builder-modal"),
  ];
  const algunoAbierto = overlays.some((el) => el && !el.classList.contains("is-hidden"));
  document.body.style.overflow = algunoAbierto ? "hidden" : "";
}

async function marcarMantenimientoHecho(inst, triggerBtn = null) {
  if (!inst) return;
  const labelSpan = triggerBtn ? triggerBtn.querySelector("span") : null;
  const originalLabel = labelSpan ? labelSpan.textContent : "";

  if (triggerBtn) triggerBtn.disabled = true;
  if (labelSpan) labelSpan.textContent = "Guardando...";

  try {
    const proximoMant = sumarMesesISO(new Date(), 6);
    const notaLinea = `[${obtenerFechaDDMMYYYY()}] Mantenimiento preventivo realizado`;
    const notasPrevias = String(inst.notas || "").trim();
    const notasActualizadas = notasPrevias ? `${notasPrevias}\n${notaLinea}` : notaLinea;

    if (portalState.demoMode === "admin") {
      const target = portalState.demoInstallations.find((x) => String(x.id) === String(inst.id));
      if (target) {
        target.proximo_mantenimiento = proximoMant;
        target.estado = "activa";
        target.notas = notasActualizadas;
      }
      renderAdminDashboard(portalState.demoQuotes, portalState.demoInstallations, portalState.demoTickets);
      mostrarAvisoInstalaciones(
        `Mantenimiento registrado para ${inst.cliente_nombre}. Próximo mantenimiento: ${formatoFecha(proximoMant)}.`,
        "success"
      );
      return;
    }

    const sb = getSupabaseClient();
    if (!sb) {
      mostrarAvisoInstalaciones("No hay conexión activa con Supabase.", "error");
      return;
    }

    const { error } = await sb
      .from("instalaciones")
      .update({
        proximo_mantenimiento: proximoMant,
        estado: "activa",
        notas: notasActualizadas,
      })
      .eq("id", inst.id);

    if (error) {
      mostrarAvisoInstalaciones(`No se pudo actualizar el mantenimiento: ${error.message}`, "error");
      return;
    }

    await cargarDatosAdmin();
    mostrarAvisoInstalaciones(
      `Mantenimiento registrado para ${inst.cliente_nombre}. Próximo mantenimiento: ${formatoFecha(proximoMant)}.`,
      "success"
    );
  } finally {
    if (triggerBtn) triggerBtn.disabled = false;
    if (labelSpan) labelSpan.textContent = originalLabel || "Mantenimiento hecho ✓";
  }
}

async function marcarPagoRealizado(inst, triggerBtn = null) {
  if (!inst) return;
  const labelSpan = triggerBtn ? triggerBtn.querySelector("span") : null;
  const originalLabel = labelSpan ? labelSpan.textContent : "";

  if (triggerBtn) triggerBtn.disabled = true;
  if (labelSpan) labelSpan.textContent = "Registrando...";

  try {
    const hoyISO = obtenerHoyISO();

    if (portalState.demoMode === "admin") {
      const target = portalState.demoInstallations.find((x) => String(x.id) === String(inst.id));
      if (target) {
        target.ultimo_pago = hoyISO;
        target.estado_pago = "al_dia";
      }
      renderAdminDashboard(portalState.demoQuotes, portalState.demoInstallations, portalState.demoTickets);
      mostrarAvisoInstalaciones(
        `Pago mensual registrado para ${inst.cliente_nombre} (${formatoFecha(hoyISO)}).`,
        "success"
      );
      return;
    }

    const sb = getSupabaseClient();
    if (!sb) {
      mostrarAvisoInstalaciones("No hay conexión activa con Supabase.", "error");
      return;
    }

    const { error } = await sb
      .from("instalaciones")
      .update({
        ultimo_pago: hoyISO,
        estado_pago: "al_dia",
      })
      .eq("id", inst.id);

    if (error) {
      if (esErrorColumnaPagoFaltante(error)) {
        mostrarAvisoInstalaciones(
          "Faltan las columnas de mensualidad en Supabase. Ejecuta la actualización SQL de mensualidades para guardar pagos.",
          "info"
        );
      } else {
        mostrarAvisoInstalaciones(`No se pudo registrar el pago: ${error.message}`, "error");
      }
      return;
    }

    await cargarDatosAdmin();
    mostrarAvisoInstalaciones(
      `Pago mensual registrado para ${inst.cliente_nombre} (${formatoFecha(hoyISO)}).`,
      "success"
    );
  } finally {
    if (triggerBtn) triggerBtn.disabled = false;
    if (labelSpan) labelSpan.textContent = originalLabel || "Marcar pagado ✓";
  }
}

/* =========================================================================
   Modal: Editar Instalación (Feature #4 + #5)
   ========================================================================= */
function cerrarModalEditarInstalacion() {
  const modal = document.getElementById("admin-edit-inst-modal");
  if (!modal) return;
  modal.classList.add("is-hidden");
  ocultarAlerta(document.getElementById("admin-edit-inst-feedback"));
  actualizarBloqueoScrollModales();
}

function abrirModalEditarInstalacion(inst) {
  if (!inst) return;
  const modal = document.getElementById("admin-edit-inst-modal");
  if (!modal) return;

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val ?? "";
  };

  const codeEl = document.getElementById("admin-edit-inst-code");
  if (codeEl) codeEl.textContent = formatearCodigoServicio(inst.id);

  setVal("edit-inst-id", inst.id);
  setVal("edit-inst-nombre", inst.cliente_nombre || "");
  setVal("edit-inst-telefono", inst.cliente_telefono || "");
  setVal("edit-inst-email", inst.client_email || "");
  setVal("edit-inst-zona", inst.direccion_zona || "");

  const modSelect = document.getElementById("edit-inst-modalidad");
  if (modSelect) {
    const modVal = inst.modalidad || "Alquiler Mensual";
    const existe = Array.from(modSelect.options).some((o) => o.value === modVal);
    modSelect.value = existe ? modVal : "Suministro e Instalación";
  }

  setVal("edit-inst-equipos", inst.equipos_resumen || "");
  setVal("edit-inst-seriales", inst.seriales || "");
  setVal("edit-inst-fecha", inst.fecha_instalacion ? String(inst.fecha_instalacion).slice(0, 10) : "");
  setVal("edit-inst-garantia", inst.garantia_hasta ? String(inst.garantia_hasta).slice(0, 10) : "");
  setVal("edit-inst-mantenimiento", inst.proximo_mantenimiento ? String(inst.proximo_mantenimiento).slice(0, 10) : "");
  setVal("edit-inst-estado", ["activa", "mantenimiento_pendiente", "pausada"].includes(inst.estado) ? inst.estado : "activa");
  setVal("edit-inst-notas", inst.notas || "");

  setVal("edit-inst-monto", inst.monto_mensual != null && Number(inst.monto_mensual) > 0 ? inst.monto_mensual : "");
  setVal("edit-inst-dia-cobro", inst.dia_cobro != null && Number(inst.dia_cobro) > 0 ? inst.dia_cobro : "");
  setVal("edit-inst-ultimo-pago", inst.ultimo_pago ? String(inst.ultimo_pago).slice(0, 10) : "");

  const estadoPagoCalculado = inst.estado_pago || calcularEstadoPago(inst).code;
  setVal(
    "edit-inst-estado-pago",
    ["al_dia", "por_vencer", "vencida"].includes(estadoPagoCalculado) ? estadoPagoCalculado : "al_dia"
  );

  ocultarAlerta(document.getElementById("admin-edit-inst-feedback"));
  modal.classList.remove("is-hidden");
  actualizarBloqueoScrollModales();
  const focusEl = document.getElementById("edit-inst-nombre");
  if (focusEl) setTimeout(() => focusEl.focus(), 40);
}

function inicializarModalEditarInstalacion() {
  const modal = document.getElementById("admin-edit-inst-modal");
  const form = document.getElementById("admin-edit-inst-form");
  const btnClose = document.getElementById("btn-edit-inst-close");
  const btnCancel = document.getElementById("btn-edit-inst-cancel");
  const btnSave = document.getElementById("btn-edit-inst-save");
  const fb = document.getElementById("admin-edit-inst-feedback");
  if (!modal || !form) return;

  if (btnClose) btnClose.addEventListener("click", cerrarModalEditarInstalacion);
  if (btnCancel) btnCancel.addEventListener("click", cerrarModalEditarInstalacion);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) cerrarModalEditarInstalacion();
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const idRaw = document.getElementById("edit-inst-id").value;
    const id = Number(idRaw);
    if (!Number.isFinite(id) || id <= 0) return;

    const basePayload = {
      cliente_nombre: document.getElementById("edit-inst-nombre").value.trim(),
      cliente_telefono: document.getElementById("edit-inst-telefono").value.trim(),
      client_email: document.getElementById("edit-inst-email").value.trim(),
      direccion_zona: document.getElementById("edit-inst-zona").value.trim(),
      modalidad: document.getElementById("edit-inst-modalidad").value,
      equipos_resumen: document.getElementById("edit-inst-equipos").value.trim(),
      seriales: document.getElementById("edit-inst-seriales").value.trim(),
      fecha_instalacion: document.getElementById("edit-inst-fecha").value || obtenerHoyISO(),
      garantia_hasta: document.getElementById("edit-inst-garantia").value || null,
      proximo_mantenimiento: document.getElementById("edit-inst-mantenimiento").value || null,
      estado: document.getElementById("edit-inst-estado").value || "activa",
      notas: document.getElementById("edit-inst-notas").value.trim(),
    };

    const montoRaw = parseFloat(document.getElementById("edit-inst-monto").value);
    const diaCobroRaw = parseInt(document.getElementById("edit-inst-dia-cobro").value, 10);
    const ultimoPagoVal = document.getElementById("edit-inst-ultimo-pago").value || null;
    const estadoPagoVal = document.getElementById("edit-inst-estado-pago").value || "al_dia";

    const paymentPayload = {
      monto_mensual: Number.isFinite(montoRaw) && montoRaw > 0 ? montoRaw : null,
      dia_cobro:
        Number.isFinite(diaCobroRaw) && diaCobroRaw >= 1 && diaCobroRaw <= 31 ? diaCobroRaw : null,
      ultimo_pago: ultimoPagoVal,
      estado_pago: estadoPagoVal,
    };

    const fullPayload = { ...basePayload, ...paymentPayload };

    if (portalState.demoMode === "admin") {
      const target = portalState.demoInstallations.find((x) => Number(x.id) === id);
      if (target) {
        Object.assign(target, fullPayload);
      }
      cerrarModalEditarInstalacion();
      renderAdminDashboard(portalState.demoQuotes, portalState.demoInstallations, portalState.demoTickets);
      mostrarAvisoInstalaciones("Cambios guardados en la instalación (modo demo).", "success");
      return;
    }

    const sb = getSupabaseClient();
    if (!sb) {
      mostrarAlerta(fb, "No hay conexión activa con Supabase.", "error");
      return;
    }

    if (btnSave) {
      btnSave.disabled = true;
      btnSave.textContent = "Guardando...";
    }
    ocultarAlerta(fb);

    try {
      const { error } = await sb.from("instalaciones").update(fullPayload).eq("id", id);
      if (error) {
        if (esErrorColumnaPagoFaltante(error)) {
          const { error: baseErr } = await sb.from("instalaciones").update(basePayload).eq("id", id);
          if (baseErr) {
            mostrarAlerta(fb, `Error al guardar cambios: ${baseErr.message}`, "error");
            return;
          }
          cerrarModalEditarInstalacion();
          await cargarDatosAdmin();
          mostrarAvisoInstalaciones(
            "Instalación actualizada. Nota: para guardar monto mensual, día de cobro y estado de pago, ejecuta primero la actualización SQL de mensualidades en Supabase.",
            "info"
          );
          return;
        }
        mostrarAlerta(fb, `Error al guardar cambios: ${error.message}`, "error");
        return;
      }

      cerrarModalEditarInstalacion();
      await cargarDatosAdmin();
      mostrarAvisoInstalaciones("Instalación actualizada correctamente.", "success");
    } finally {
      if (btnSave) {
        btnSave.disabled = false;
        btnSave.textContent = "Guardar cambios";
      }
    }
  });
}

/* =========================================================================
   Modal: Generador de Presupuesto Formal PDF a medida (Feature #6)
   ========================================================================= */
function cerrarModalPdfBuilder() {
  const modal = document.getElementById("admin-pdf-builder-modal");
  if (!modal) return;
  modal.classList.add("is-hidden");
  ocultarAlerta(document.getElementById("admin-pdf-feedback"));
  actualizarBloqueoScrollModales();
}

function recalcularTotalPdf() {
  const list = document.getElementById("pdf-items-list");
  const totalEl = document.getElementById("pdf-total-display");
  const modEl = document.getElementById("pdf-modalidad");
  if (!list || !totalEl) return 0;

  let total = 0;
  list.querySelectorAll(".pdf-item-row").forEach((row) => {
    const qty = Math.max(0, parseFloat(row.querySelector(".pdf-item-qty")?.value) || 0);
    const price = Math.max(0, parseFloat(row.querySelector(".pdf-item-price")?.value) || 0);
    const sub = qty * price;
    total += sub;
    const subEl = row.querySelector(".pdf-item-sub");
    if (subEl) subEl.textContent = `$${formatearMontoUSD(sub, true)}`;
  });

  const esAlquiler = String(modEl?.value || "").toLowerCase().includes("alquiler");
  totalEl.textContent = `$${formatearMontoUSD(total, true)} USD${esAlquiler ? " / mes" : ""}`;
  return total;
}

function crearFilaItemPdf(desc = "", qty = 1, price = 0) {
  const list = document.getElementById("pdf-items-list");
  if (!list) return;

  const row = document.createElement("div");
  row.className = "pdf-item-row";
  row.innerHTML = `
    <input type="text" class="text-input pdf-item-desc" placeholder="Descripción del equipo o servicio" value="${escapeHtml(desc)}" aria-label="Descripción del ítem" />
    <input type="number" class="text-input pdf-item-qty" min="1" step="1" value="${escapeHtml(qty)}" aria-label="Cantidad" />
    <input type="number" class="text-input pdf-item-price" min="0" step="0.01" value="${escapeHtml(price)}" aria-label="Precio unitario USD" />
    <span class="pdf-item-sub">$0.00</span>
    <button type="button" class="pdf-item-remove" aria-label="Eliminar ítem" title="Eliminar ítem">&times;</button>
  `;

  row.querySelectorAll("input").forEach((inp) => {
    inp.addEventListener("input", recalcularTotalPdf);
  });

  const removeBtn = row.querySelector(".pdf-item-remove");
  if (removeBtn) {
    removeBtn.addEventListener("click", () => {
      if (list.querySelectorAll(".pdf-item-row").length <= 1) {
        row.querySelector(".pdf-item-desc").value = "";
        row.querySelector(".pdf-item-qty").value = "1";
        row.querySelector(".pdf-item-price").value = "0";
      } else {
        row.remove();
      }
      recalcularTotalPdf();
    });
  }

  list.appendChild(row);
  recalcularTotalPdf();
}

function inicializarFilasDefaultPdf() {
  const list = document.getElementById("pdf-items-list");
  if (!list) return;
  list.innerHTML = "";
  crearFilaItemPdf("Sistema CCTV 8 Cámaras IP 4MP + NVR 8CH + Disco 2TB", 1, 680);
  crearFilaItemPdf("Instalación, cableado estructurado, configuración app móvil y garantía 1 año", 1, 180);
}

function obtenerDatosPresupuestoPdf() {
  const cliente = (document.getElementById("pdf-cliente")?.value || "").trim();
  const zona = (document.getElementById("pdf-zona")?.value || "").trim();
  const telefono = (document.getElementById("pdf-telefono")?.value || "").trim();
  const modalidad = document.getElementById("pdf-modalidad")?.value || "Suministro e Instalación";
  const validez = (document.getElementById("pdf-validez")?.value || "7 días hábiles").trim();
  const notas = (document.getElementById("pdf-notas")?.value || "").trim();

  const items = [];
  document.querySelectorAll("#pdf-items-list .pdf-item-row").forEach((row) => {
    const desc = (row.querySelector(".pdf-item-desc")?.value || "").trim();
    const qty = Math.max(1, parseFloat(row.querySelector(".pdf-item-qty")?.value) || 1);
    const price = Math.max(0, parseFloat(row.querySelector(".pdf-item-price")?.value) || 0);
    if (desc) {
      items.push({ desc, qty, price, subtotal: qty * price });
    }
  });

  const total = items.reduce((sum, it) => sum + it.subtotal, 0);
  return { cliente, zona, telefono, modalidad, validez, notas, items, total };
}

function abrirModalPdfBuilder() {
  const modal = document.getElementById("admin-pdf-builder-modal");
  const list = document.getElementById("pdf-items-list");
  if (!modal) return;
  if (list && list.children.length === 0) {
    inicializarFilasDefaultPdf();
  } else {
    recalcularTotalPdf();
  }
  ocultarAlerta(document.getElementById("admin-pdf-feedback"));
  modal.classList.remove("is-hidden");
  actualizarBloqueoScrollModales();
  const focusEl = document.getElementById("pdf-cliente");
  if (focusEl) setTimeout(() => focusEl.focus(), 40);
}

async function generarPresupuestoCustomPDF(triggerBtn = null) {
  const fb = document.getElementById("admin-pdf-feedback");
  const datos = obtenerDatosPresupuestoPdf();
  if (!datos.cliente) {
    mostrarAlerta(fb, "Ingresa el nombre del cliente o condominio antes de generar el PDF.", "error");
    return;
  }
  if (!datos.items.length) {
    mostrarAlerta(fb, "Agrega al menos un ítem con descripción para generar el presupuesto.", "error");
    return;
  }

  const jsPDFCtor = window.jspdf && window.jspdf.jsPDF;
  if (!jsPDFCtor) {
    mostrarAlerta(fb, "La librería de PDF aún no está disponible. Verifica tu conexión e intenta de nuevo.", "error");
    return;
  }

  const labelSpan = triggerBtn ? triggerBtn.querySelector("span") : null;
  const originalLabel = labelSpan ? labelSpan.textContent : "";
  if (triggerBtn) triggerBtn.disabled = true;
  if (labelSpan) labelSpan.textContent = "Generando PDF...";
  ocultarAlerta(fb);

  try {
    const logoDataUrl = await cargarLogoDataUrl("assets/logo.png");
    const doc = new jsPDFCtor({ orientation: "portrait", unit: "mm", format: "a4" });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const marginX = 15;
    const contentW = pageW - marginX * 2;
    const hoyISO = obtenerHoyISO();
    const fechaEmision = limpiarTextoPdf(formatoFecha(hoyISO)).replace(/\./g, "");
    const refCodigo = `PRES-${hoyISO.replace(/-/g, "")}`;
    const esAlquiler = datos.modalidad.toLowerCase().includes("alquiler");

    const NAVY = [11, 27, 50];
    const NAVY_MID = [19, 41, 75];
    const BLUE = [18, 70, 166];
    const BLUE_BG = [239, 244, 255];
    const RED = [200, 30, 43];
    const INK_900 = [15, 23, 42];
    const INK_700 = [51, 65, 85];
    const INK_500 = [100, 116, 139];
    const BORDER = [203, 213, 225];
    const SUBTLE = [248, 250, 252];

    const drawFooter = () => {
      const footY = pageH - 16;
      doc.setDrawColor(...BORDER);
      doc.setLineWidth(0.3);
      doc.line(marginX, footY, pageW - marginX, footY);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.2);
      doc.setTextColor(...NAVY);
      doc.text(
        "Servicio Integral PV C.A. · Caracas, Venezuela · WhatsApp: +58 414-118-4141 · Instagram: @serviciointegralpv_ccs",
        pageW / 2,
        footY + 5.2,
        { align: "center" }
      );

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.2);
      doc.setTextColor(...INK_500);
      doc.text(
        `Presupuesto técnico formal emitido el ${fechaEmision} · Referencia: ${refCodigo}`,
        pageW / 2,
        footY + 9.8,
        { align: "center" }
      );
    };

    // 1. Banner corporativo azul marino #0B1B32
    doc.setFillColor(...NAVY);
    doc.rect(0, 0, pageW, 43, "F");
    doc.setFillColor(...RED);
    doc.rect(0, 43, pageW, 1.8, "F");

    const logoCx = 27;
    const logoCy = 21.5;
    doc.setFillColor(255, 255, 255);
    doc.circle(logoCx, logoCy, 13.5, "F");
    if (logoDataUrl) {
      doc.addImage(logoDataUrl, "PNG", logoCx - 12, logoCy - 12, 24, 24);
    } else {
      doc.setDrawColor(...BLUE);
      doc.setLineWidth(0.8);
      doc.circle(logoCx, logoCy, 11.5, "S");
      doc.setTextColor(...NAVY);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.text("SIPV", logoCx, logoCy + 1.5, { align: "center" });
    }

    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.text("SERVICIO INTEGRAL PV C.A.", 46, 16);

    doc.setTextColor(186, 230, 253);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.text("Presupuesto Técnico Formal", 46, 23.5);

    doc.setTextColor(203, 213, 225);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.1);
    doc.text("Seguridad Electrónica · Videovigilancia CCTV · Control de Acceso · Caracas", 46, 30);
    doc.text("WhatsApp: +58 414-118-4141  ·  @serviciointegralpv_ccs", 46, 35.2);

    const badgeW = 46;
    const badgeX = pageW - marginX - badgeW;
    doc.setFillColor(...NAVY_MID);
    doc.setDrawColor(56, 189, 248);
    doc.setLineWidth(0.35);
    doc.roundedRect(badgeX, 9.5, badgeW, 24, 2.5, 2.5, "FD");

    doc.setTextColor(148, 163, 184);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.6);
    doc.text("REFERENCIA", badgeX + badgeW / 2, 15, { align: "center" });

    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.text(refCodigo, badgeX + badgeW / 2, 22.5, { align: "center" });

    doc.setTextColor(186, 230, 253);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.text(`Fecha: ${fechaEmision}`, badgeX + badgeW / 2, 29.5, { align: "center" });

    let y = 53;

    const drawSectionTitle = (numero, titulo) => {
      doc.setFillColor(...BLUE);
      doc.rect(marginX, y - 3.6, 2.4, 4.8, "F");
      doc.setTextColor(...NAVY);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10.2);
      doc.text(`${numero}. ${titulo}`, marginX + 5, y);
      y += 4;
    };

    // 2. Caja de datos del cliente
    drawSectionTitle("1", "DATOS DEL CLIENTE Y CONDICIONES GENERALES");
    const boxY = y;
    const clienteTxt = limpiarTextoPdf(datos.cliente);
    const zonaTxt = limpiarTextoPdf(datos.zona || "Caracas, Venezuela");
    const telTxt = limpiarTextoPdf(datos.telefono || "Por confirmar");
    const modTxt = limpiarTextoPdf(datos.modalidad);
    const validezTxt = limpiarTextoPdf(datos.validez || "7 días hábiles");

    const clienteLines = doc.splitTextToSize(clienteTxt, 82);
    const zonaLines = doc.splitTextToSize(zonaTxt, 82);
    const row1H = Math.max(clienteLines.length, zonaLines.length) * 4.5 + 7;
    const boxH = row1H + 16;

    doc.setFillColor(...SUBTLE);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.3);
    doc.roundedRect(marginX, boxY, contentW, boxH, 3, 3, "FD");

    const col1X = marginX + 6;
    const col2X = marginX + contentW / 2 + 4;
    let cy = boxY + 6.5;

    const drawClientField = (x, label, value) => {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7);
      doc.setTextColor(...INK_500);
      doc.text(label.toUpperCase(), x, cy);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.4);
      doc.setTextColor(...INK_900);
      doc.text(value, x, cy + 4.7);
    };

    drawClientField(col1X, "Cliente / Condominio", clienteLines);
    drawClientField(col2X, "Zona / Ubicación", zonaLines);
    cy += row1H;

    doc.setDrawColor(226, 232, 240);
    doc.line(marginX + 5, cy - 3.5, marginX + contentW - 5, cy - 3.5);

    const col3W = (contentW - 12) / 3;
    drawClientField(marginX + 6, "Teléfono / WhatsApp", telTxt);
    drawClientField(marginX + 6 + col3W, "Modalidad", modTxt);
    drawClientField(marginX + 6 + col3W * 2, "Validez", validezTxt);

    y = boxY + boxH + 10;

    // 3. Tabla de ítems con filas alternadas
    drawSectionTitle("2", "DETALLE DE EQUIPOS Y SERVICIOS");

    const colNumW = 10;
    const colQtyW = 16;
    const colPriceW = 28;
    const colSubW = 30;
    const colDescW = contentW - colNumW - colQtyW - colPriceW - colSubW;

    const xNum = marginX;
    const xDesc = xNum + colNumW;
    const xQty = xDesc + colDescW;
    const xPrice = xQty + colQtyW;
    const xSub = xPrice + colPriceW;

    const drawTableHeader = () => {
      const hdrH = 8.5;
      doc.setFillColor(...NAVY_MID);
      doc.roundedRect(marginX, y, contentW, hdrH, 1.8, 1.8, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.8);
      doc.text("#", xNum + colNumW / 2, y + 5.6, { align: "center" });
      doc.text("DESCRIPCIÓN", xDesc + 3, y + 5.6);
      doc.text("CANT.", xQty + colQtyW / 2, y + 5.6, { align: "center" });
      doc.text("P. UNIT (USD)", xPrice + colPriceW - 3, y + 5.6, { align: "right" });
      doc.text("SUBTOTAL", xSub + colSubW - 3, y + 5.6, { align: "right" });
      y += hdrH;
    };

    drawTableHeader();

    datos.items.forEach((item, idx) => {
      const descClean = limpiarTextoPdf(item.desc);
      const descLines = doc.splitTextToSize(descClean, colDescW - 6);
      const rowH = Math.max(10, descLines.length * 4.5 + 5);

      if (y + rowH > pageH - 58) {
        drawFooter();
        doc.addPage();
        y = 18;
        drawTableHeader();
      }

      if (idx % 2 === 1) {
        doc.setFillColor(...SUBTLE);
      } else {
        doc.setFillColor(255, 255, 255);
      }
      doc.setDrawColor(...BORDER);
      doc.setLineWidth(0.25);
      doc.rect(marginX, y, contentW, rowH, "FD");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(...INK_500);
      doc.text(String(idx + 1), xNum + colNumW / 2, y + 6, { align: "center" });

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.9);
      doc.setTextColor(...INK_900);
      doc.text(descLines, xDesc + 3, y + 5.8);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.8);
      doc.setTextColor(...INK_700);
      doc.text(String(item.qty), xQty + colQtyW / 2, y + 6, { align: "center" });
      doc.text(`$${formatearMontoUSD(item.price, true)}`, xPrice + colPriceW - 3, y + 6, { align: "right" });

      doc.setFont("helvetica", "bold");
      doc.setTextColor(...NAVY);
      doc.text(`$${formatearMontoUSD(item.subtotal, true)}`, xSub + colSubW - 3, y + 6, { align: "right" });

      y += rowH;
    });

    y += 5;

    // 4. Resumen Total USD destacado
    if (y + 22 > pageH - 42) {
      drawFooter();
      doc.addPage();
      y = 20;
    }

    const totalBoxW = 86;
    const totalBoxX = pageW - marginX - totalBoxW;
    const totalBoxH = 16;
    doc.setFillColor(...BLUE_BG);
    doc.setDrawColor(...BLUE);
    doc.setLineWidth(0.5);
    doc.roundedRect(totalBoxX, y, totalBoxW, totalBoxH, 2.5, 2.5, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.6);
    doc.setTextColor(...INK_500);
    doc.text(
      esAlquiler ? "TOTAL MENSUAL ESTIMADO" : "TOTAL PRESUPUESTO (USD)",
      totalBoxX + 5,
      y + 6.2
    );

    doc.setFont("helvetica", "bold");
    doc.setFontSize(13.5);
    doc.setTextColor(...NAVY);
    doc.text(
      `$${formatearMontoUSD(datos.total, true)} USD${esAlquiler ? " / mes" : ""}`,
      totalBoxX + totalBoxW - 5,
      y + 12.2,
      { align: "right" }
    );

    y += totalBoxH + 10;

    // 5. Notas, condiciones y garantía
    if (y + 30 > pageH - 40) {
      drawFooter();
      doc.addPage();
      y = 20;
    }

    drawSectionTitle("3", "CONDICIONES, ALCANCE Y GARANTÍA");
    const notasLimpias = limpiarTextoPdf(
      datos.notas ||
        "Incluye suministro e instalación profesional, configuración de acceso remoto en app móvil y garantía técnica por 1 año."
    );
    const notasLines = doc.splitTextToSize(notasLimpias, contentW - 8);
    const notasBoxH = Math.max(18, notasLines.length * 4.6 + 10);

    doc.setFillColor(...SUBTLE);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.3);
    doc.roundedRect(marginX, y, contentW, notasBoxH, 2.5, 2.5, "FD");

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.7);
    doc.setTextColor(...INK_700);
    doc.text(notasLines, marginX + 4, y + 6.5);
    y += notasBoxH + 10;

    // 6. Línea de firma y aprobación
    const footY = pageH - 16;
    if (y + 22 > footY - 8) {
      drawFooter();
      doc.addPage();
      y = 26;
    }
    const sigY = Math.min(Math.max(y + 12, 246), footY - 16);
    const sigW = 68;
    const leftSigX = marginX + 10;
    const rightSigX = pageW - marginX - 10 - sigW;

    doc.setDrawColor(...INK_500);
    doc.setLineWidth(0.35);
    doc.line(leftSigX, sigY, leftSigX + sigW, sigY);
    doc.line(rightSigX, sigY, rightSigX + sigW, sigY);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.6);
    doc.setTextColor(...NAVY);
    doc.text("Por Servicio Integral PV C.A.", leftSigX + sigW / 2, sigY + 5, { align: "center" });
    doc.text("Aprobación del Cliente", rightSigX + sigW / 2, sigY + 5, { align: "center" });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    doc.setTextColor(...INK_500);
    doc.text("Dirección Técnica", leftSigX + sigW / 2, sigY + 9.5, { align: "center" });
    const clienteFirma = clienteTxt.length > 34 ? `${clienteTxt.slice(0, 31)}...` : clienteTxt;
    doc.text(clienteFirma, rightSigX + sigW / 2, sigY + 9.5, { align: "center" });

    drawFooter();

    doc.save(`presupuesto-sipv-${hoyISO}.pdf`);
    mostrarAlerta(fb, `Presupuesto descargado como presupuesto-sipv-${hoyISO}.pdf`, "success");
  } finally {
    if (triggerBtn) triggerBtn.disabled = false;
    if (labelSpan) labelSpan.textContent = originalLabel || "Descargar Presupuesto PDF";
  }
}

function inicializarModalPdfBuilder() {
  const btnOpen = document.getElementById("btn-open-pdf-builder");
  const modal = document.getElementById("admin-pdf-builder-modal");
  const form = document.getElementById("admin-pdf-builder-form");
  const btnClose = document.getElementById("btn-pdf-builder-close");
  const btnAddItem = document.getElementById("btn-pdf-add-item");
  const btnWa = document.getElementById("btn-pdf-wa");
  const btnGenerate = document.getElementById("btn-pdf-generate");
  const modSelect = document.getElementById("pdf-modalidad");
  const fb = document.getElementById("admin-pdf-feedback");

  if (btnOpen) {
    btnOpen.addEventListener("click", abrirModalPdfBuilder);
  }
  if (!modal || !form) return;

  if (btnClose) btnClose.addEventListener("click", cerrarModalPdfBuilder);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) cerrarModalPdfBuilder();
  });

  if (btnAddItem) {
    btnAddItem.addEventListener("click", () => {
      crearFilaItemPdf("", 1, 0);
      const inputs = document.querySelectorAll("#pdf-items-list .pdf-item-desc");
      const last = inputs[inputs.length - 1];
      if (last) last.focus();
    });
  }

  if (modSelect) {
    modSelect.addEventListener("change", recalcularTotalPdf);
  }

  if (btnWa) {
    btnWa.addEventListener("click", () => {
      const datos = obtenerDatosPresupuestoPdf();
      if (!datos.items.length) {
        mostrarAlerta(fb, "Agrega al menos un ítem antes de enviar por WhatsApp.", "error");
        return;
      }
      ocultarAlerta(fb);
      const esAlquiler = datos.modalidad.toLowerCase().includes("alquiler");
      const lineasItems = datos.items
        .map(
          (it, idx) =>
            `${idx + 1}. ${it.desc} (x${it.qty}) — $${formatearMontoUSD(it.subtotal, true)} USD`
        )
        .join("\n");
      const saludo = datos.cliente ? `Hola ${datos.cliente}, ` : "Hola, ";
      const msg = [
        `${saludo}te compartimos el presupuesto técnico formal de Servicio Integral PV C.A.:`,
        "",
        `• Modalidad: ${datos.modalidad}`,
        datos.zona ? `• Zona: ${datos.zona}` : null,
        `• Validez: ${datos.validez}`,
        "",
        "Detalle:",
        lineasItems,
        "",
        `Total estimado: $${formatearMontoUSD(datos.total, true)} USD${esAlquiler ? " / mes" : ""}`,
        datos.notas ? `\nNotas: ${datos.notas}` : null,
        "\nQuedamos atentos para coordinar la instalación o inspección técnica.",
      ]
        .filter(Boolean)
        .join("\n");

      const waHref = construirLinkWaAdmin(datos.telefono, msg);
      window.open(waHref, "_blank", "noopener,noreferrer");
    });
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    generarPresupuestoCustomPDF(btnGenerate);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const editModal = document.getElementById("admin-edit-inst-modal");
    const pdfModal = document.getElementById("admin-pdf-builder-modal");
    if (editModal && !editModal.classList.contains("is-hidden")) {
      cerrarModalEditarInstalacion();
    } else if (pdfModal && !pdfModal.classList.contains("is-hidden")) {
      cerrarModalPdfBuilder();
    }
  });
}

let confirmModalCleanup = null;

function abrirConfirmacionBorrado({ title, message, onConfirm }) {
  const modal = document.getElementById("admin-confirm-modal");
  const titleEl = document.getElementById("admin-confirm-title");
  const msgEl = document.getElementById("admin-confirm-msg");
  const errEl = document.getElementById("admin-confirm-error");
  const btnCancel = document.getElementById("btn-confirm-cancel");
  const btnAccept = document.getElementById("btn-confirm-accept");
  if (!modal || !titleEl || !msgEl || !btnCancel || !btnAccept) return;

  if (typeof confirmModalCleanup === "function") {
    confirmModalCleanup();
  }

  titleEl.textContent = title || "¿Borrar cotizaciones?";
  msgEl.textContent = message || "¿Estás seguro de que deseas borrar las cotizaciones seleccionadas?";
  if (errEl) {
    errEl.textContent = "";
    errEl.classList.add("is-hidden");
  }

  let busy = false;
  btnCancel.disabled = false;
  btnAccept.disabled = false;
  btnAccept.textContent = "Aceptar";

  const cerrar = () => {
    if (busy) return;
    modal.classList.add("is-hidden");
    document.body.style.overflow = "";
    if (typeof confirmModalCleanup === "function") {
      confirmModalCleanup();
      confirmModalCleanup = null;
    }
  };

  const handleBackdrop = (e) => {
    if (e.target === modal) cerrar();
  };

  const handleKeyDown = (e) => {
    if (e.key === "Escape") cerrar();
  };

  const handleAccept = async () => {
    if (busy) return;
    busy = true;
    btnCancel.disabled = true;
    btnAccept.disabled = true;
    btnAccept.textContent = "Borrando...";
    if (errEl) errEl.classList.add("is-hidden");

    try {
      await onConfirm();
      busy = false;
      cerrar();
    } catch (err) {
      busy = false;
      btnCancel.disabled = false;
      btnAccept.disabled = false;
      btnAccept.textContent = "Aceptar";
      if (errEl) {
        errEl.textContent = err?.message || "No se pudo completar el borrado. Intenta de nuevo.";
        errEl.classList.remove("is-hidden");
      }
    }
  };

  btnCancel.addEventListener("click", cerrar);
  btnAccept.addEventListener("click", handleAccept);
  modal.addEventListener("click", handleBackdrop);
  document.addEventListener("keydown", handleKeyDown);

  confirmModalCleanup = () => {
    btnCancel.removeEventListener("click", cerrar);
    btnAccept.removeEventListener("click", handleAccept);
    modal.removeEventListener("click", handleBackdrop);
    document.removeEventListener("keydown", handleKeyDown);
  };

  modal.classList.remove("is-hidden");
  document.body.style.overflow = "hidden";
  btnCancel.focus();
}

async function eliminarCotizacionesPorIds(ids) {
  const cleanIds = (ids || []).map((v) => Number(v)).filter((n) => Number.isFinite(n) && n > 0);
  if (!cleanIds.length) return;

  if (portalState.demoMode === "admin") {
    const idSet = new Set(cleanIds);
    portalState.demoQuotes = portalState.demoQuotes.filter((x) => !idSet.has(Number(x.id)));
    renderAdminDashboard(portalState.demoQuotes, portalState.demoInstallations, portalState.demoTickets);
    return;
  }

  const sb = getSupabaseClient();
  if (!sb) {
    throw new Error("No hay conexión activa con Supabase.");
  }

  const query =
    cleanIds.length === 1
      ? sb.from("cotizaciones").delete().eq("id", cleanIds[0])
      : sb.from("cotizaciones").delete().in("id", cleanIds);

  const { error } = await query;
  if (error) {
    throw new Error(error.message || "Error de permisos al eliminar cotizaciones.");
  }

  await cargarDatosAdmin();
}

function cambiarPestanaAdmin(tab) {
  if (!tab) return;
  document.querySelectorAll("[data-admin-tab]").forEach((b) => {
    b.classList.toggle("is-active", b.dataset.adminTab === tab);
  });
  ["cotizaciones", "instalaciones", "soporte"].forEach((panel) => {
    const el = document.getElementById(`admin-panel-${panel}`);
    if (el) el.classList.toggle("is-hidden", panel !== tab);
  });
}

function sumarMesesISO(fechaBase, meses) {
  const d = new Date(fechaBase.getTime());
  d.setMonth(d.getMonth() + meses);
  return d.toISOString().slice(0, 10);
}

function pasarCotizacionAInstalacion(quote) {
  if (!quote) return;
  cambiarPestanaAdmin("instalaciones");

  const panelInst = document.getElementById("admin-panel-instalaciones");
  const details = panelInst ? panelInst.querySelector(".admin-form-collapse") : null;
  if (details) details.open = true;

  const nombreVal =
    quote.cliente_nombre && quote.cliente_nombre.toLowerCase() !== "visitante web"
      ? quote.cliente_nombre
      : "";
  const zonaVal =
    quote.zona && !quote.zona.toLowerCase().includes("por confirmar")
      ? quote.zona
      : "";

  const modRaw = String(quote.modalidad || "").toLowerCase();
  let modalidadVal = "Suministro e Instalación";
  if (modRaw.includes("alquiler")) modalidadVal = "Alquiler Mensual";
  else if (modRaw.includes("financ")) modalidadVal = "Financiamiento";

  const partesEquipos = [];
  if (quote.camaras) {
    partesEquipos.push(`${quote.camaras} Cámaras ${quote.tecnologia || "CCTV"}`.trim());
  }
  if (quote.grabador) partesEquipos.push(quote.grabador);
  if (quote.disco_tb) partesEquipos.push(`Disco ${quote.disco_tb}TB`);
  if (
    quote.extras &&
    !["ninguno", "solo sistema cctv"].includes(String(quote.extras).trim().toLowerCase())
  ) {
    partesEquipos.push(quote.extras);
  }

  const hoy = new Date();
  const hoyISO = hoy.toISOString().slice(0, 10);
  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val;
  };

  setVal("inst-nombre", nombreVal);
  setVal("inst-telefono", quote.cliente_telefono || "");
  setVal("inst-email", "");
  setVal("inst-zona", zonaVal);
  setVal("inst-modalidad", modalidadVal);
  setVal("inst-equipos", partesEquipos.join(" + "));
  setVal("inst-seriales", "");
  setVal("inst-fecha", hoyISO);
  setVal("inst-garantia", sumarMesesISO(hoy, 12));
  setVal("inst-mantenimiento", sumarMesesISO(hoy, 6));
  setVal(
    "inst-monto",
    modalidadVal === "Alquiler Mensual" && Number(quote.rango_min) > 0 ? String(quote.rango_min) : ""
  );
  setVal("inst-dia-cobro", modalidadVal !== "Suministro e Instalación" ? "5" : "");

  const fb = document.getElementById("admin-inst-feedback");
  if (fb) {
    mostrarAlerta(
      fb,
      "Datos cargados desde la cotización aceptada. Completa correo o seriales si aplica y guarda la instalación.",
      "info"
    );
  }

  const form = document.getElementById("admin-inst-form");
  if (form) {
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  const focusTarget = !nombreVal
    ? document.getElementById("inst-nombre")
    : document.getElementById("inst-email") || document.getElementById("inst-seriales");
  if (focusTarget) {
    setTimeout(() => focusTarget.focus(), 250);
  }
}

function obtenerDiasMantenimiento(inst, hoyMs) {
  if (!inst || !inst.proximo_mantenimiento) return null;
  const mantMs = new Date(`${inst.proximo_mantenimiento}T12:00:00`).getTime();
  if (Number.isNaN(mantMs)) return null;
  return Math.ceil((mantMs - hoyMs) / 86400000);
}

function renderAdminInsights(quotes, installations) {
  const quotesChartEl = document.getElementById("admin-chart-quotes");
  const convBadgeEl = document.getElementById("admin-conversion-badge");
  const zonesChartEl = document.getElementById("admin-chart-zones");
  const zonesTotalEl = document.getElementById("admin-zones-total");

  // Tarjeta 1: Resumen de Cotizaciones por Estado
  if (quotesChartEl) {
    const totalQuotes = quotes.length;
    const statusDefs = [
      { key: "pendiente", label: "Pendientes", tone: "is-pendiente" },
      { key: "contactado", label: "En seguimiento", tone: "is-contactado" },
      { key: "cerrado", label: "Aceptadas", tone: "is-cerrado" },
      { key: "descartado", label: "Descartadas", tone: "is-descartado" },
    ];
    const countsByStatus = statusDefs.reduce((acc, item) => {
      acc[item.key] = quotes.filter((q) => q.estado === item.key).length;
      return acc;
    }, {});
    const convRate = totalQuotes > 0 ? Math.round((countsByStatus.cerrado / totalQuotes) * 100) : 0;
    if (convBadgeEl) {
      convBadgeEl.textContent = `${convRate}% aceptadas`;
      convBadgeEl.classList.toggle("is-positive", convRate > 0);
    }

    if (!totalQuotes) {
      quotesChartEl.innerHTML = '<p class="insight-empty">Aún no hay cotizaciones para analizar.</p>';
    } else {
      quotesChartEl.innerHTML = statusDefs
        .map((st) => {
          const count = countsByStatus[st.key];
          const pct = Math.round((count / totalQuotes) * 100);
          return `
            <div class="insight-bar-row">
              <div class="insight-bar-meta">
                <span class="insight-bar-label">${st.label}</span>
                <span class="insight-bar-value"><strong>${count}</strong> · ${pct}%</span>
              </div>
              <div class="insight-bar-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${st.label}: ${count} (${pct}%)">
                <span class="insight-bar-fill ${st.tone}" style="width: ${pct}%"></span>
              </div>
            </div>
          `;
        })
        .join("");
    }
  }

  // Tarjeta 2: Zonas de Caracas más activas (Top 4 combinado)
  if (zonesChartEl) {
    const zoneMap = new Map();
    const registrarZona = (raw) => {
      const norm = normalizarZonaCaracas(raw);
      if (!norm) return;
      const prev = zoneMap.get(norm.key);
      if (prev) {
        prev.count += 1;
      } else {
        zoneMap.set(norm.key, { label: norm.label, count: 1 });
      }
    };

    quotes.forEach((q) => registrarZona(q.zona));
    installations.forEach((inst) => registrarZona(inst.direccion_zona));

    const totalRegistros = Array.from(zoneMap.values()).reduce((sum, z) => sum + z.count, 0);
    if (zonesTotalEl) {
      zonesTotalEl.textContent = `${totalRegistros} ${totalRegistros === 1 ? "registro" : "registros"}`;
    }

    const topZones = Array.from(zoneMap.values())
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "es"))
      .slice(0, 4);

    if (!topZones.length) {
      zonesChartEl.innerHTML = '<p class="insight-empty">Sin zonas registradas todavía.</p>';
    } else {
      zonesChartEl.innerHTML = topZones
        .map((z, idx) => {
          const pct = totalRegistros > 0 ? Math.round((z.count / totalRegistros) * 100) : 0;
          return `
            <div class="insight-bar-row">
              <div class="insight-bar-meta">
                <span class="insight-bar-label">
                  <span class="insight-bar-rank">#${idx + 1}</span>
                  <span>${escapeHtml(z.label)}</span>
                </span>
                <span class="insight-bar-value"><strong>${z.count}</strong> · ${pct}%</span>
              </div>
              <div class="insight-bar-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${escapeHtml(z.label)}: ${z.count} (${pct}%)">
                <span class="insight-bar-fill is-zone" style="width: ${pct}%"></span>
              </div>
            </div>
          `;
        })
        .join("");
    }
  }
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

  document.getElementById("kpi-pending-quotes").textContent = String(pendingQuotes);
  document.getElementById("kpi-active-inst").textContent = String(activeInst);
  document.getElementById("kpi-upcoming-maint").textContent = String(totalMaintAlerts);
  document.getElementById("kpi-open-tickets").textContent = String(openTickets);

  renderAdminInsights(quotes, installations);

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
      q.estado === "cerrado" ? "aceptado aceptadas cerrado cerradas" : "",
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
    coincide(
      formatearCodigoServicio(inst.id),
      inst.cliente_nombre,
      inst.cliente_telefono,
      inst.direccion_zona,
      inst.modalidad,
      inst.equipos_resumen,
      inst.seriales,
      inst.client_email,
      inst.notas
    )
  );

  const searchedMaintAlerts = searchedInst.filter((inst) => {
    const diffDays = obtenerDiasMantenimiento(inst, hoy);
    return diffDays !== null && diffDays <= 30;
  });
  const searchedMonthlyInst = searchedInst.filter((inst) => esInstalacionMensual(inst));

  const activeInstView = ["todas", "alertas", "mensualidades"].includes(portalState.adminInstView)
    ? portalState.adminInstView
    : "todas";

  let filteredInst;
  if (activeInstView === "alertas") {
    filteredInst = searchedMaintAlerts.slice().sort((a, b) => {
      const dA = obtenerDiasMantenimiento(a, hoy) ?? 9999;
      const dB = obtenerDiasMantenimiento(b, hoy) ?? 9999;
      return dA - dB;
    });
  } else if (activeInstView === "mensualidades") {
    const payPriority = { vencida: 0, por_vencer: 1, al_dia: 2 };
    filteredInst = searchedMonthlyInst.slice().sort((a, b) => {
      const pA = calcularEstadoPago(a);
      const pB = calcularEstadoPago(b);
      const rankDiff = (payPriority[pA.code] ?? 3) - (payPriority[pB.code] ?? 3);
      if (rankDiff !== 0) return rankDiff;
      return pA.diaCobro - pB.diaCobro;
    });
  } else {
    filteredInst = searchedInst.slice().sort((a, b) => {
      const dA = obtenerDiasMantenimiento(a, hoy);
      const dB = obtenerDiasMantenimiento(b, hoy);
      const alertA = dA !== null && dA <= 30;
      const alertB = dB !== null && dB <= 30;
      if (alertA && alertB) return dA - dB;
      if (alertA) return -1;
      if (alertB) return 1;
      return 0;
    });
  }

  const filteredTickets = tickets.filter((t) =>
    coincide(t.asunto, t.descripcion, t.cliente_nombre, t.cliente_telefono, t.estado)
  );

  portalState.adminFiltered = {
    quotes: filteredQuotes,
    installations: filteredInst,
    tickets: filteredTickets,
  };

  // Cotizaciones Admin
  document.getElementById("admin-quotes-count").textContent = String(filteredQuotes.length);
  const btnDeleteAllQuotes = document.getElementById("btn-delete-quotes-all");
  if (btnDeleteAllQuotes) {
    btnDeleteAllQuotes.disabled = filteredQuotes.length === 0;
  }
  const qContainer = document.getElementById("admin-quotes-list");
  const quoteFilterDefs = [
    { key: "todas", label: "Todas", count: quoteCounts.todas },
    { key: "pendiente", label: "Pendientes", count: quoteCounts.pendiente },
    { key: "contactado", label: "En seguimiento", count: quoteCounts.contactado },
    { key: "cerrado", label: "Aceptadas", count: quoteCounts.cerrado },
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
        const convertBtnHtml =
          q.estado === "cerrado"
            ? `<button type="button" class="btn btn-sm btn-pill admin-convert-btn" data-convert-quote-id="${q.id}" title="Cargar estos datos en el formulario de Instalaciones">
                ${SHIELD_CHECK_ICON_SVG}
                <span>Pasar a Instalación</span>
              </button>`
            : "";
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
              <option value="cerrado" ${q.estado === "cerrado" ? "selected" : ""}>Aceptado</option>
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
            ${convertBtnHtml}
            <button type="button" class="admin-trash-btn admin-trash-btn-card" data-delete-quote-id="${q.id}" data-delete-quote-name="${escapeHtml(q.cliente_nombre || "Visitante web")}" title="Eliminar esta cotización" aria-label="Eliminar cotización de ${escapeHtml(q.cliente_nombre || "Visitante web")}">
              ${TRASH_ICON_SVG}
              <span>Eliminar</span>
            </button>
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

    qContainer.querySelectorAll("[data-convert-quote-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = Number(btn.dataset.convertQuoteId);
        const quote = filteredQuotes.find((x) => Number(x.id) === id);
        if (quote) pasarCotizacionAInstalacion(quote);
      });
    });

    qContainer.querySelectorAll("[data-delete-quote-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = Number(btn.dataset.deleteQuoteId);
        const nombre = btn.dataset.deleteQuoteName || "Visitante web";
        abrirConfirmacionBorrado({
          title: "¿Eliminar cotización?",
          message: `¿Estás seguro de que deseas borrar la cotización de "${nombre}"? Esta acción no se puede deshacer.`,
          onConfirm: () => eliminarCotizacionesPorIds([id]),
        });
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

  const instViewDefs = [
    { key: "todas", label: "Todas", count: searchedInst.length },
    { key: "alertas", label: "Alertas Mant.", count: searchedMaintAlerts.length },
    { key: "mensualidades", label: "Mensualidades", count: searchedMonthlyInst.length },
  ];
  const instSegmentedHtml = `
    <div class="admin-filter-pills admin-inst-segmented" role="group" aria-label="Filtrar instalaciones por vista">
      ${instViewDefs
        .map(
          (v) => `
        <button type="button" class="admin-filter-pill${activeInstView === v.key ? " is-active" : ""}" data-inst-view="${v.key}" aria-pressed="${activeInstView === v.key}">
          <span>${v.label}</span>
          <span class="admin-filter-count">${v.count}</span>
        </button>`
        )
        .join("")}
    </div>
  `;

  let billingBarHtml = "";
  if (activeInstView === "mensualidades") {
    let alDiaCount = 0;
    let porVencerCount = 0;
    let vencidasCount = 0;
    let totalMensualUSD = 0;

    filteredInst.forEach((inst) => {
      const pay = calcularEstadoPago(inst);
      if (pay.code === "vencida") vencidasCount += 1;
      else if (pay.code === "por_vencer") porVencerCount += 1;
      else alDiaCount += 1;
      const m = Number(inst.monto_mensual);
      if (Number.isFinite(m) && m > 0) totalMensualUSD += m;
    });

    billingBarHtml = `
      <div class="admin-billing-bar" role="status" aria-label="Resumen de mensualidades">
        <div class="admin-billing-stats">
          <span class="admin-billing-pill is-al-dia">Al día: <strong>${alDiaCount}</strong></span>
          <span class="admin-billing-pill is-por-vencer">Por vencer: <strong>${porVencerCount}</strong></span>
          <span class="admin-billing-pill is-vencida">Vencidas: <strong>${vencidasCount}</strong></span>
        </div>
        <div class="admin-billing-total">
          Mensualidad estimada: <strong>$${formatearMontoUSD(totalMensualUSD)} USD/mes</strong>
        </div>
      </div>
    `;
  }

  let maintBannerHtml = "";
  if (totalMaintAlerts > 0 && activeInstView !== "mensualidades") {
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
        <button type="button" class="admin-maint-toggle${activeInstView === "alertas" ? " is-active" : ""}" data-toggle-maint-only aria-pressed="${activeInstView === "alertas"}">
          ${activeInstView === "alertas" ? "Mostrar todas" : `Ver solo alertas (${totalMaintAlerts})`}
        </button>
      </div>
    `;
  }

  if (!filteredInst.length) {
    const emptyInstMsg = query
      ? "Ninguna instalación coincide con tu búsqueda."
      : activeInstView === "alertas"
        ? "No hay instalaciones con alertas de mantenimiento en los próximos 30 días."
        : activeInstView === "mensualidades"
          ? "Aún no hay instalaciones bajo Alquiler Mensual o Financiamiento."
          : "Aún no hay instalaciones registradas.";
    iContainer.innerHTML = `${instSegmentedHtml}${billingBarHtml}${maintBannerHtml}<p class="portal-empty">${emptyInstMsg}</p>`;
  } else {
    const mesActualTxt = obtenerMesActualEs();
    const instCardsHtml = filteredInst
      .map((inst) => {
        const codigo = formatearCodigoServicio(inst.id);
        let maintAlertHtml = "";
        const diffDays = obtenerDiasMantenimiento(inst, hoy);
        if (diffDays !== null) {
          if (diffDays < 0) {
            maintAlertHtml = `<span class="maint-badge maint-overdue">Mantenimiento vencido (${Math.abs(diffDays)}d)</span>`;
          } else if (diffDays <= 30) {
            maintAlertHtml = `<span class="maint-badge maint-soon">Mant. en ${diffDays === 0 ? "hoy" : `${diffDays} días`}</span>`;
          }
        }

        const esMensual = esInstalacionMensual(inst);
        const payInfo = esMensual ? calcularEstadoPago(inst) : null;
        const montoNum = Number(inst.monto_mensual);
        const tieneMonto = Number.isFinite(montoNum) && montoNum > 0;
        const payBadgeHtml = payInfo
          ? `<span class="pay-badge pay-${escapeHtml(payInfo.code)}">${escapeHtml(payInfo.label)}</span>`
          : "";
        const billingChipHtml =
          esMensual && tieneMonto
            ? `<span class="billing-chip">$${escapeHtml(formatearMontoUSD(montoNum))}/mes · Día ${escapeHtml(payInfo.diaCobro)}</span>`
            : "";

        const waMantHref = construirLinkWaAdmin(
          inst.cliente_telefono,
          `Hola ${inst.cliente_nombre}, te escribimos de Servicio Integral PV C.A. para recordarte el mantenimiento preventivo de tu sistema (${inst.equipos_resumen}) en ${inst.direccion_zona}. ¿Qué día te viene mejor para coordinar la visita?`
        );

        const montoWaTexto = tieneMonto ? ` por $${formatearMontoUSD(montoNum)} USD` : "";
        const waCuotaHref = construirLinkWaAdmin(
          inst.cliente_telefono,
          `Hola ${inst.cliente_nombre}, te saludamos de Servicio Integral PV C.A. Te escribimos amablemente para recordarte la cuota de ${inst.modalidad} correspondiente a ${mesActualTxt}${montoWaTexto} (día de cobro ${payInfo ? payInfo.diaCobro : 5}). Quedamos atentos para enviarte los datos de pago o confirmar tu comprobante. ¡Gracias por tu confianza!`
        );

        return `
        <article class="portal-item-card admin-item-card">
          <div class="portal-item-top">
            <div class="admin-item-heading">
              <div class="admin-title-row">
                <span class="code-chip">${escapeHtml(codigo)}</span>
                <strong>${escapeHtml(inst.cliente_nombre)}</strong>
                ${maintAlertHtml}
                ${payBadgeHtml}
                ${billingChipHtml}
              </div>
              <p class="portal-item-meta">${escapeHtml(inst.modalidad)} · ${escapeHtml(inst.direccion_zona)} ${inst.cliente_telefono ? `· ${escapeHtml(inst.cliente_telefono)}` : ""}</p>
            </div>
            <span class="status-pill status-${escapeHtml(inst.estado)}">${escapeHtml(formatoEstadoTexto(inst.estado))}</span>
          </div>
          <p class="portal-item-detail"><strong>Equipos:</strong> ${escapeHtml(inst.equipos_resumen)}</p>
          ${inst.seriales ? `<p class="portal-item-detail"><strong>Seriales:</strong> ${escapeHtml(inst.seriales)}</p>` : ""}
          ${inst.notas ? `<p class="portal-item-detail portal-item-notes"><strong>Notas:</strong> ${escapeHtml(inst.notas)}</p>` : ""}
          <div class="portal-item-dates">
            <span class="date-chip">Instalado: <strong>${formatoFecha(inst.fecha_instalacion)}</strong></span>
            <span class="date-chip">Garantía: <strong>${formatoFecha(inst.garantia_hasta)}</strong></span>
            <span class="date-chip">Próx. Mant.: <strong>${formatoFecha(inst.proximo_mantenimiento)}</strong></span>
            ${esMensual && inst.ultimo_pago ? `<span class="date-chip date-chip-pay">Últ. pago: <strong>${formatoFecha(inst.ultimo_pago)}</strong></span>` : ""}
          </div>
          <div class="portal-item-actions">
            ${
              inst.cliente_telefono
                ? `<a href="${waMantHref}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-sm btn-pill admin-wa-btn">
                    ${WA_ICON_SVG}
                    <span>Recordar mantenimiento</span>
                  </a>`
                : ""
            }
            <button type="button" class="btn btn-sm btn-pill btn-maint-done" data-maint-done-id="${escapeHtml(inst.id)}" title="Registrar mantenimiento completado hoy (+6 meses)">
              ${CHECK_ICON_SVG}
              <span>Mantenimiento hecho ✓</span>
            </button>
            ${
              esMensual
                ? `<button type="button" class="btn btn-sm btn-pill btn-pay-done${payInfo.paidThisMonth ? " is-paid" : ""}" data-pay-done-id="${escapeHtml(inst.id)}" title="Marcar cuota mensual como pagada hoy">
                    ${CHECK_ICON_SVG}
                    <span>Marcar pagado ✓</span>
                  </button>
                  <a href="${waCuotaHref}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-pill btn-wa-cuota" title="Enviar recordatorio de cuota por WhatsApp">
                    ${WA_ICON_SVG}
                    <span>Recordar cuota</span>
                  </a>`
                : ""
            }
            <button type="button" class="btn btn-sm btn-pill btn-cert-pdf" data-cert-id="${escapeHtml(inst.id)}">
              ${PDF_ICON_SVG}
              <span>Certificado PDF</span>
            </button>
            <button type="button" class="btn btn-sm btn-pill btn-edit-inst" data-edit-inst-id="${escapeHtml(inst.id)}" title="Editar datos de la instalación">
              ${EDIT_ICON_SVG}
              <span>Editar</span>
            </button>
          </div>
        </article>
      `;
      })
      .join("");

    iContainer.innerHTML = `${instSegmentedHtml}${billingBarHtml}${maintBannerHtml}${instCardsHtml}`;

    iContainer.querySelectorAll("[data-cert-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = installations.find((x) => String(x.id) === String(btn.dataset.certId));
        if (target) generarCertificadoPDF(target, btn);
      });
    });

    iContainer.querySelectorAll("[data-maint-done-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = installations.find((x) => String(x.id) === String(btn.dataset.maintDoneId));
        if (target) marcarMantenimientoHecho(target, btn);
      });
    });

    iContainer.querySelectorAll("[data-pay-done-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = installations.find((x) => String(x.id) === String(btn.dataset.payDoneId));
        if (target) marcarPagoRealizado(target, btn);
      });
    });

    iContainer.querySelectorAll("[data-edit-inst-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = installations.find((x) => String(x.id) === String(btn.dataset.editInstId));
        if (target) abrirModalEditarInstalacion(target);
      });
    });
  }

  iContainer.querySelectorAll("[data-inst-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      portalState.adminInstView = btn.dataset.instView || "todas";
      renderAdminDashboard(quotes, installations, tickets);
    });
  });

  const maintToggleBtn = iContainer.querySelector("[data-toggle-maint-only]");
  if (maintToggleBtn) {
    maintToggleBtn.addEventListener("click", () => {
      portalState.adminInstView = activeInstView === "alertas" ? "todas" : "alertas";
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
      cambiarPestanaAdmin(btn.dataset.adminTab);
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

  // Exportar Excel (.xlsx) corporativo con colores y respaldo CSV sin conexión
  const mostrarFeedbackExport = (btn, mensaje) => {
    const span = btn ? btn.querySelector("span") : null;
    if (!span) return;
    const prev = span.textContent;
    span.textContent = mensaje;
    btn.classList.add("is-exported");
    setTimeout(() => {
      span.textContent = prev;
      btn.classList.remove("is-exported");
    }, 1800);
  };

  const btnExportQuotes = document.getElementById("btn-export-quotes-csv");
  if (btnExportQuotes) {
    btnExportQuotes.addEventListener("click", () => {
      const lista = portalState.adminFiltered?.quotes ?? portalState.adminCache?.quotes ?? [];
      if (!lista.length) {
        mostrarFeedbackExport(btnExportQuotes, "Sin datos");
        return;
      }
      const hoyStr = new Date().toISOString().slice(0, 10);
      const headers = [
        "ID",
        "Fecha",
        "Cliente",
        "Teléfono",
        "Zona",
        "Modalidad",
        "Inmueble",
        "Cámaras",
        "Tecnología",
        "Grabador",
        "Disco (TB)",
        "Extras",
        "Rango Mín (USD)",
        "Rango Máx (USD)",
        "Estado",
      ];
      const rows = lista.map((q) => [
        q.id ?? "",
        formatoFecha(q.created_at),
        q.cliente_nombre || "Visitante web",
        q.cliente_telefono || "",
        q.zona || "",
        q.modalidad || "",
        q.inmueble || "",
        q.camaras ?? "",
        q.tecnologia || "",
        q.grabador || "",
        q.disco_tb ?? "",
        q.extras || "",
        q.rango_min ?? "",
        q.rango_max ?? "",
        formatoEstadoTexto(q.estado),
      ]);
      const sections = [
        { title: "Datos del Cliente", start: 0, end: 4, bannerBg: "1E3A8A", subBg: "DBEAFE", subFg: "1E3A8A" },
        { title: "Sistema Cotizado", start: 5, end: 11, bannerBg: "2563EB", subBg: "E0F2FE", subFg: "0369A1" },
        { title: "Estimado y Estado", start: 12, end: 14, bannerBg: "0F766E", subBg: "CCFBF1", subFg: "115E59" },
      ];
      exportarExcel(`cotizaciones-sipv-${hoyStr}.xlsx`, headers, rows, "Cotizaciones", sections);
      mostrarFeedbackExport(btnExportQuotes, "Excel descargado");
    });
  }

  const btnDeleteQuotesAll = document.getElementById("btn-delete-quotes-all");
  if (btnDeleteQuotesAll) {
    btnDeleteQuotesAll.addEventListener("click", () => {
      const lista = portalState.adminFiltered?.quotes ?? portalState.adminCache?.quotes ?? [];
      if (!lista.length) return;
      const count = lista.length;
      abrirConfirmacionBorrado({
        title: count === 1 ? "¿Borrar esta cotización?" : `¿Borrar ${count} cotizaciones?`,
        message:
          count === 1
            ? `¿Estás seguro de que deseas borrar la cotización de "${lista[0].cliente_nombre || "Visitante web"}"? Esta acción no se puede deshacer.`
            : `¿Estás seguro de que deseas borrar las ${count} cotizaciones mostradas? Esta acción no se puede deshacer.`,
        onConfirm: () => eliminarCotizacionesPorIds(lista.map((q) => q.id)),
      });
    });
  }

  const btnExportInst = document.getElementById("btn-export-inst-csv");
  if (btnExportInst) {
    btnExportInst.addEventListener("click", () => {
      const lista = portalState.adminFiltered?.installations ?? portalState.adminCache?.installations ?? [];
      if (!lista.length) {
        mostrarFeedbackExport(btnExportInst, "Sin datos");
        return;
      }
      const hoyStr = new Date().toISOString().slice(0, 10);
      const headers = [
        "Código",
        "Cliente",
        "Teléfono",
        "Correo",
        "Zona",
        "Modalidad",
        "Equipos Instalados",
        "Seriales",
        "Fecha Instalación",
        "Garantía Hasta",
        "Próximo Mantenimiento",
        "Estado",
      ];
      const rows = lista.map((inst) => [
        formatearCodigoServicio(inst.id),
        inst.cliente_nombre || "",
        inst.cliente_telefono || "",
        inst.client_email || "",
        inst.direccion_zona || "",
        inst.modalidad || "",
        inst.equipos_resumen || "",
        inst.seriales || "",
        inst.fecha_instalacion || "",
        inst.garantia_hasta || "",
        inst.proximo_mantenimiento || "",
        formatoEstadoTexto(inst.estado),
      ]);
      const sections = [
        { title: "Datos del Cliente", start: 0, end: 4, bannerBg: "1E3A8A", subBg: "DBEAFE", subFg: "1E3A8A" },
        { title: "Equipos y Servicio", start: 5, end: 7, bannerBg: "2563EB", subBg: "E0F2FE", subFg: "0369A1" },
        { title: "Garantía y Mantenimiento", start: 8, end: 11, bannerBg: "0F766E", subBg: "CCFBF1", subFg: "115E59" },
      ];
      exportarExcel(`instalaciones-sipv-${hoyStr}.xlsx`, headers, rows, "Instalaciones", sections);
      mostrarFeedbackExport(btnExportInst, "Excel descargado");
    });
  }

  // Registrar instalación (Admin)
  document.getElementById("admin-inst-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fb = document.getElementById("admin-inst-feedback");
    const basePayload = {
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

    const montoRaw = parseFloat(document.getElementById("inst-monto")?.value);
    const diaCobroRaw = parseInt(document.getElementById("inst-dia-cobro")?.value, 10);
    const billingExtra = {};
    if (Number.isFinite(montoRaw) && montoRaw > 0) {
      billingExtra.monto_mensual = montoRaw;
    }
    if (Number.isFinite(diaCobroRaw) && diaCobroRaw >= 1 && diaCobroRaw <= 31) {
      billingExtra.dia_cobro = diaCobroRaw;
    }
    const fullPayload = { ...basePayload, ...billingExtra };

    if (portalState.demoMode === "admin") {
      const nextDemoId =
        Math.max(200, ...portalState.demoInstallations.map((x) => Number(x.id) || 0)) + 1;
      portalState.demoInstallations.unshift({
        id: nextDemoId,
        notas: "",
        ultimo_pago: null,
        estado_pago: null,
        ...fullPayload,
      });
      renderAdminDashboard(portalState.demoQuotes, portalState.demoInstallations, portalState.demoTickets);
      e.target.reset();
      if (fechaInput) fechaInput.valueAsDate = new Date();
      mostrarAlerta(fb, "Instalación agregada (modo demo).", "success");
      return;
    }

    const sb = getSupabaseClient();
    if (!sb) return;
    const { error } = await sb.from("instalaciones").insert(fullPayload);
    if (error) {
      if (Object.keys(billingExtra).length > 0 && esErrorColumnaPagoFaltante(error)) {
        const { error: baseErr } = await sb.from("instalaciones").insert(basePayload);
        if (baseErr) {
          mostrarAlerta(fb, `Error al guardar: ${baseErr.message}`, "error");
          return;
        }
        e.target.reset();
        if (fechaInput) fechaInput.valueAsDate = new Date();
        mostrarAlerta(
          fb,
          "Instalación registrada. Nota: ejecuta la actualización SQL de mensualidades en Supabase para guardar monto mensual y día de cobro.",
          "info"
        );
        await cargarDatosAdmin();
        return;
      }
      mostrarAlerta(fb, `Error al guardar: ${error.message}`, "error");
      return;
    }
    e.target.reset();
    if (fechaInput) fechaInput.valueAsDate = new Date();
    mostrarAlerta(fb, "¡Instalación registrada correctamente!", "success");
    await cargarDatosAdmin();
  });

  inicializarModalEditarInstalacion();
  inicializarModalPdfBuilder();

  cargarSesionActual();
}

document.addEventListener("DOMContentLoaded", inicializarPortal);
