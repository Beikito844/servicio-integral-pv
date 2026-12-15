#!/usr/bin/env node
/* ==========================================================================
   Servicio Integral PV C.A. — Cierre Diario Automático (8:00 PM VET / UTC-4)
   Consulta cotizaciones abiertas del día en Supabase, genera el Excel (.xlsx)
   a color y un correo corporativo HTML, archiva el día en `cierres_diarios`
   y reinicia el panel de cotizaciones a 0 para el día siguiente.
   ========================================================================== */

const SUPABASE_URL = (process.env.SUPABASE_URL || "https://jcjjgsgccwekxyowrcmf.supabase.co").replace(/\/+$/, "");
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const GMAIL_USER = process.env.GMAIL_USER || "beikervillarroel37@gmail.com";
const GMAIL_APP_PASSWORD = process.env.GMAIL_APP_PASSWORD || "";
const CIERRE_DESTINATARIOS = process.env.CIERRE_DESTINATARIOS || GMAIL_USER;
const PANEL_URL = "https://beikito844.github.io/servicio-integral-pv/acceso.html";
const IS_DRY_RUN = process.argv.includes("--dry-run");

function getVenezuelaDateParts(now = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Caracas",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  const isoDate = `${parts.year}-${parts.month}-${parts.day}`;
  const horaVet = `${parts.hour}:${parts.minute} VET`;
  const fechaLegible = new Intl.DateTimeFormat("es-VE", {
    timeZone: "America/Caracas",
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(now);
  return { isoDate, horaVet, fechaLegible };
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatoEstadoTexto(estado) {
  const mapa = {
    pendiente: "Pendiente",
    contactado: "En seguimiento",
    cerrado: "Aceptado",
    descartado: "Descartado",
  };
  return mapa[estado] || String(estado || "Pendiente");
}

function estiloEstadoBadge(estadoTexto) {
  const norm = String(estadoTexto || "").toLowerCase();
  if (norm.includes("aceptad") || norm.includes("cerrad")) return { bg: "DCFCE7", fg: "166534" };
  if (norm.includes("seguimiento") || norm.includes("contactad")) return { bg: "DBEAFE", fg: "1E40AF" };
  if (norm.includes("pendiente")) return { bg: "FEF3C7", fg: "92400E" };
  return { bg: "E2E8F0", fg: "475569" };
}

function formatoFechaCorta(iso) {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("es-VE", {
      timeZone: "America/Caracas",
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return String(iso).slice(0, 16);
  }
}

export function resumirCotizaciones(quotes) {
  const lista = Array.isArray(quotes) ? quotes : [];
  const total_cotizaciones = lista.length;
  const total_pendientes = lista.filter((q) => q.estado === "pendiente").length;
  const total_seguimiento = lista.filter((q) => q.estado === "contactado").length;
  const total_aceptadas = lista.filter((q) => q.estado === "cerrado").length;
  const total_descartadas = lista.filter((q) => q.estado === "descartado").length;
  const monto_min_total = lista.reduce((acc, q) => acc + (Number(q.rango_min) || 0), 0);
  const monto_max_total = lista.reduce((acc, q) => acc + (Number(q.rango_max) || 0), 0);
  return {
    total_cotizaciones,
    total_pendientes,
    total_seguimiento,
    total_aceptadas,
    total_descartadas,
    monto_min_total,
    monto_max_total,
  };
}

export function construirCorreoHtml({ fechaLegible, horaVet, resumen, quotes }) {
  const filasHtml = quotes.length
    ? quotes
        .map((q, idx) => {
          const estadoTxt = formatoEstadoTexto(q.estado);
          const badge = estiloEstadoBadge(estadoTxt);
          const rowBg = idx % 2 === 0 ? "#ffffff" : "#f8fafc";
          const sufijo = String(q.modalidad || "").toLowerCase().includes("alquiler") ? "/mes" : "";
          return `
            <tr style="background:${rowBg};">
              <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-weight:700;color:#1e3a8a;">#${escapeHtml(q.id)}</td>
              <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;">
                <strong style="color:#0f172a;">${escapeHtml(q.cliente_nombre || "Visitante web")}</strong><br/>
                <span style="font-size:12px;color:#64748b;">${escapeHtml(q.cliente_telefono || "Sin teléfono")} · ${escapeHtml(q.zona || "Caracas")}</span>
              </td>
              <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#334155;">
                ${escapeHtml(q.modalidad)} · ${escapeHtml(q.camaras)} cám. (${escapeHtml(q.tecnologia)})<br/>
                <span style="font-size:12px;color:#64748b;">${escapeHtml(q.grabador)} · Disco ${escapeHtml(q.disco_tb)}TB</span>
              </td>
              <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-weight:700;color:#0f766e;text-align:right;white-space:nowrap;">
                $${escapeHtml(q.rango_min)}–$${escapeHtml(q.rango_max)} USD${sufijo}
              </td>
              <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;text-align:center;">
                <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:#${badge.bg};color:#${badge.fg};font-size:12px;font-weight:700;">${escapeHtml(estadoTxt)}</span>
              </td>
            </tr>`;
        })
        .join("")
    : `
      <tr>
        <td colspan="5" style="padding:24px;text-align:center;color:#64748b;font-size:14px;">
          Hoy no se registraron cotizaciones nuevas antes del cierre de las ${escapeHtml(horaVet)}.
        </td>
      </tr>`;

  return `
<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:24px;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#0f172a;">
  <div style="max-width:760px;margin:0 auto;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 12px 32px rgba(11,27,50,0.08);">
    <div style="background:linear-gradient(135deg,#0b1b32,#1e3a8a);padding:26px 28px;color:#ffffff;">
      <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#93c5fd;font-weight:700;">Servicio Integral PV C.A. · Cierre Diario Automático</div>
      <h1 style="margin:6px 0 4px;font-size:22px;line-height:1.25;">Resumen del día — ${escapeHtml(fechaLegible)}</h1>
      <div style="font-size:13px;color:#cbd5e1;">Ejecutado a las ${escapeHtml(horaVet)} · Panel de hoy reiniciado a 0 y respaldado en Historial de Cierres.</div>
    </div>

    <div style="padding:24px 28px;">
      <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border-spacing:10px 0;margin:0 -10px 22px;">
        <tr>
          <td style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;padding:14px;text-align:center;">
            <div style="font-size:11px;color:#1e40af;font-weight:700;text-transform:uppercase;">Total Hoy</div>
            <div style="font-size:24px;font-weight:800;color:#0b1b32;margin-top:4px;">${resumen.total_cotizaciones}</div>
          </td>
          <td style="background:#fef3c7;border:1px solid #fde68a;border-radius:12px;padding:14px;text-align:center;">
            <div style="font-size:11px;color:#92400e;font-weight:700;text-transform:uppercase;">Pendientes</div>
            <div style="font-size:24px;font-weight:800;color:#92400e;margin-top:4px;">${resumen.total_pendientes}</div>
          </td>
          <td style="background:#dcfce7;border:1px solid #bbf7d0;border-radius:12px;padding:14px;text-align:center;">
            <div style="font-size:11px;color:#166534;font-weight:700;text-transform:uppercase;">Aceptadas</div>
            <div style="font-size:24px;font-weight:800;color:#166534;margin-top:4px;">${resumen.total_aceptadas}</div>
          </td>
          <td style="background:#ccfbf1;border:1px solid #99f6e4;border-radius:12px;padding:14px;text-align:center;">
            <div style="font-size:11px;color:#115e59;font-weight:700;text-transform:uppercase;">Estimado USD</div>
            <div style="font-size:18px;font-weight:800;color:#0f766e;margin-top:6px;">$${resumen.monto_min_total.toLocaleString("en-US")}–$${resumen.monto_max_total.toLocaleString("en-US")}</div>
          </td>
        </tr>
      </table>

      <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:13px;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
        <thead>
          <tr style="background:#1d4ed8;color:#ffffff;">
            <th style="padding:10px 12px;text-align:left;">ID</th>
            <th style="padding:10px 12px;text-align:left;">Cliente / Zona</th>
            <th style="padding:10px 12px;text-align:left;">Sistema Cotizado</th>
            <th style="padding:10px 12px;text-align:right;">Rango USD</th>
            <th style="padding:10px 12px;text-align:center;">Estado</th>
          </tr>
        </thead>
        <tbody>
          ${filasHtml}
        </tbody>
      </table>

      <div style="margin-top:24px;text-align:center;">
        <a href="${PANEL_URL}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 24px;border-radius:999px;">
          Abrir Panel Administrador
        </a>
      </div>
    </div>

    <div style="background:#f8fafc;padding:14px 28px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;text-align:center;">
      Servicio Integral PV C.A. · Seguridad Electrónica · Caracas, Venezuela · Adjunto: Excel (.xlsx) corporativo del día.
    </div>
  </div>
</body>
</html>`;
}

async function generarExcelBuffer(quotes, isoDate) {
  let XLSX;
  try {
    const mod = await import("xlsx-js-style");
    XLSX = mod.default || mod;
  } catch {
    return null;
  }

  const headers = [
    "ID",
    "Hora",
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
  const sections = [
    { title: "Datos del Cliente", start: 0, end: 4, bannerBg: "1E3A8A", subBg: "DBEAFE", subFg: "1E3A8A" },
    { title: "Sistema Cotizado", start: 5, end: 11, bannerBg: "2563EB", subBg: "E0F2FE", subFg: "0369A1" },
    { title: "Estimado y Estado", start: 12, end: 14, bannerBg: "0F766E", subBg: "CCFBF1", subFg: "115E59" },
  ];
  const rows = quotes.map((q) => [
    q.id ?? "",
    formatoFechaCorta(q.created_at),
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

  const colCount = headers.length;
  const encode = XLSX.utils.encode_cell;
  const ws = {};
  const merges = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: colCount - 1 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: colCount - 1 } },
  ];
  const bordeFino = {
    top: { style: "thin", color: { rgb: "CBD5E1" } },
    bottom: { style: "thin", color: { rgb: "CBD5E1" } },
    left: { style: "thin", color: { rgb: "CBD5E1" } },
    right: { style: "thin", color: { rgb: "CBD5E1" } },
  };

  for (let c = 0; c < colCount; c += 1) {
    ws[encode({ r: 0, c })] = {
      v: c === 0 ? `SERVICIO INTEGRAL PV C.A. — CIERRE DIARIO ${isoDate}` : "",
      t: "s",
      s: {
        font: { name: "Calibri", sz: 13, bold: true, color: { rgb: "FFFFFF" } },
        fill: { patternType: "solid", fgColor: { rgb: "0B1B32" } },
        alignment: { horizontal: "left", vertical: "center" },
      },
    };
    ws[encode({ r: 1, c })] = {
      v: c === 0 ? `Cierre automático 8:00 PM VET  ·  Cotizaciones: ${rows.length}  ·  Caracas, Venezuela` : "",
      t: "s",
      s: {
        font: { name: "Calibri", sz: 9.5, italic: true, color: { rgb: "1E3A8A" } },
        fill: { patternType: "solid", fgColor: { rgb: "F1F5F9" } },
        alignment: { horizontal: "left", vertical: "center" },
        border: { bottom: { style: "thin", color: { rgb: "CBD5E1" } } },
      },
    };
  }

  const colSec = new Array(colCount).fill(null);
  sections.forEach((sec) => {
    merges.push({ s: { r: 2, c: sec.start }, e: { r: 2, c: sec.end } });
    for (let c = sec.start; c <= sec.end; c += 1) {
      colSec[c] = sec;
      ws[encode({ r: 2, c })] = {
        v: c === sec.start ? sec.title.toUpperCase() : "",
        t: "s",
        s: {
          font: { name: "Calibri", sz: 10, bold: true, color: { rgb: "FFFFFF" } },
          fill: { patternType: "solid", fgColor: { rgb: sec.bannerBg } },
          alignment: { horizontal: "center", vertical: "center" },
          border: {
            left: { style: "medium", color: { rgb: "FFFFFF" } },
            right: { style: "medium", color: { rgb: "FFFFFF" } },
          },
        },
      };
    }
  });

  headers.forEach((h, c) => {
    const sec = colSec[c];
    ws[encode({ r: 3, c })] = {
      v: h,
      t: "s",
      s: {
        font: { name: "Calibri", sz: 10.5, bold: true, color: { rgb: sec.subFg } },
        fill: { patternType: "solid", fgColor: { rgb: sec.subBg } },
        alignment: { horizontal: "center", vertical: "center", wrapText: true },
        border: {
          ...bordeFino,
          bottom: { style: "medium", color: { rgb: sec.bannerBg } },
        },
      },
    };
  });

  let sumMin = 0;
  let sumMax = 0;
  rows.forEach((fila, rowIdx) => {
    const r = 4 + rowIdx;
    const zebra = rowIdx % 2 === 0 ? "FFFFFF" : "F8FAFC";
    fila.forEach((val, c) => {
      const isUsd = (c === 12 || c === 13) && val !== "" && !Number.isNaN(Number(val));
      const isEstado = c === 14;
      if (c === 12 && isUsd) sumMin += Number(val);
      if (c === 13 && isUsd) sumMax += Number(val);

      let fill = { patternType: "solid", fgColor: { rgb: zebra } };
      let font = { name: "Calibri", sz: 10, color: { rgb: "0F172A" } };
      let align = { horizontal: [0, 1, 7, 10, 14].includes(c) ? "center" : "left", vertical: "center", wrapText: true };

      if (isEstado) {
        const badge = estiloEstadoBadge(val);
        fill = { patternType: "solid", fgColor: { rgb: badge.bg } };
        font = { name: "Calibri", sz: 10, bold: true, color: { rgb: badge.fg } };
      } else if (c === 0) {
        font = { name: "Calibri", sz: 10, bold: true, color: { rgb: "1E3A8A" } };
      } else if (isUsd) {
        font = { name: "Calibri", sz: 10, bold: true, color: { rgb: "0F766E" } };
        align.horizontal = "right";
      }

      const cell = {
        v: isUsd ? Number(val) : String(val ?? ""),
        t: isUsd ? "n" : "s",
        s: { font, fill, alignment: align, border: bordeFino },
      };
      if (isUsd) {
        cell.z = '"$"#,##0';
        cell.s.numFmt = '"$"#,##0';
      }
      ws[encode({ r, c })] = cell;
    });
  });

  const footerRow = 4 + rows.length;
  merges.push({ s: { r: footerRow, c: 0 }, e: { r: footerRow, c: 11 } });
  for (let c = 0; c < colCount; c += 1) {
    const isMin = c === 12;
    const isMax = c === 13;
    const isUsdTot = isMin || isMax;
    const cell = {
      v: isMin ? sumMin : isMax ? sumMax : c === 0 ? `Total cotizaciones del cierre: ${rows.length}` : "",
      t: isUsdTot ? "n" : "s",
      s: {
        font: { name: "Calibri", sz: 10, bold: true, color: { rgb: isUsdTot ? "0F766E" : "1E3A8A" } },
        fill: { patternType: "solid", fgColor: { rgb: isUsdTot ? "CCFBF1" : "EFF6FF" } },
        alignment: { horizontal: isUsdTot ? "right" : "left", vertical: "center" },
        border: { ...bordeFino, top: { style: "medium", color: { rgb: "2563EB" } } },
      },
    };
    if (isUsdTot) {
      cell.z = '"$"#,##0';
      cell.s.numFmt = '"$"#,##0';
    }
    ws[encode({ r: footerRow, c })] = cell;
  }

  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: footerRow, c: colCount - 1 } });
  ws["!merges"] = merges;
  ws["!rows"] = [{ hpt: 30 }, { hpt: 20 }, { hpt: 22 }, { hpt: 26 }, ...rows.map(() => ({ hpt: 22 })), { hpt: 24 }];
  ws["!cols"] = headers.map((h, i) => {
    const maxLen = Math.max(h.length, ...rows.map((r) => String(r[i] ?? "").length));
    return { wch: Math.min(Math.max(maxLen + 4, 12), 40) };
  });
  ws["!autofilter"] = {
    ref: XLSX.utils.encode_range({ s: { r: 3, c: 0 }, e: { r: Math.max(3, 3 + rows.length), c: colCount - 1 } }),
  };

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Cierre Diario");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
}

async function supabaseRequest(path, { method = "GET", body, prefer } = {}) {
  const headers = {
    apikey: SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
    "Content-Type": "application/json",
  };
  if (prefer) headers.Prefer = prefer;

  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Supabase ${method} ${path} (${res.status}): ${errText}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

async function main() {
  const { isoDate, horaVet, fechaLegible } = getVenezuelaDateParts();

  if (IS_DRY_RUN) {
    const sampleQuotes = [
      {
        id: 1,
        created_at: new Date().toISOString(),
        cliente_nombre: "Carlos Mendoza",
        cliente_telefono: "0414-555-1020",
        zona: "Chacao",
        modalidad: "Alquiler Mensual",
        inmueble: "Comercio",
        camaras: 8,
        tecnologia: "IP",
        grabador: "NVR 8CH",
        disco_tb: 2,
        extras: "UPS",
        rango_min: 180,
        rango_max: 240,
        estado: "cerrado",
      },
    ];
    const resumen = resumirCotizaciones(sampleQuotes);
    const html = construirCorreoHtml({ fechaLegible, horaVet, resumen, quotes: sampleQuotes });
    console.log("DRY_RUN_OK", { isoDate, horaVet, resumen, htmlLength: html.length });
    return;
  }

  if (!SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Falta el secreto SUPABASE_SERVICE_ROLE_KEY en GitHub Actions.");
  }
  if (!GMAIL_APP_PASSWORD) {
    throw new Error("Falta el secreto GMAIL_APP_PASSWORD en GitHub Actions.");
  }

  console.log(`Iniciando cierre diario automático (${isoDate} · ${horaVet})...`);

  // 1. Obtener cotizaciones activas (no archivadas)
  const quotes = await supabaseRequest("cotizaciones?archivada=eq.false&order=created_at.asc");
  const resumen = resumirCotizaciones(quotes);

  let cierreRecord = null;
  if (quotes.length > 0) {
    // 2. Guardar registro histórico en cierres_diarios
    const inserted = await supabaseRequest("cierres_diarios", {
      method: "POST",
      prefer: "return=representation",
      body: {
        fecha_cierre: isoDate,
        hora_cierre: horaVet,
        tipo: "automatico",
        ...resumen,
        detalle: quotes,
        enviado_correo: false,
      },
    });
    cierreRecord = Array.isArray(inserted) ? inserted[0] : inserted;

    // 3. Archivar las cotizaciones del día para reiniciar el panel a 0
    const idsList = quotes.map((q) => Number(q.id)).filter(Boolean).join(",");
    await supabaseRequest(`cotizaciones?id=in.(${idsList})`, {
      method: "PATCH",
      body: {
        archivada: true,
        cierre_id: cierreRecord?.id ?? null,
      },
    });
    console.log(`Archivadas ${quotes.length} cotizaciones bajo cierre #${cierreRecord?.id}.`);
  } else {
    console.log("0 cotizaciones abiertas hoy; enviando confirmación de cierre diario.");
  }

  // 4. Generar HTML + Excel (.xlsx) adjunto y enviar por Gmail
  const html = construirCorreoHtml({ fechaLegible, horaVet, resumen, quotes });
  const attachments = [];
  if (quotes.length > 0) {
    const xlsxBuf = await generarExcelBuffer(quotes, isoDate);
    if (xlsxBuf) {
      attachments.push({
        filename: `cierre-sipv-${isoDate}.xlsx`,
        content: xlsxBuf,
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
    }
  }

  const nodemailerMod = await import("nodemailer");
  const nodemailer = nodemailerMod.default || nodemailerMod;
  const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: {
      user: GMAIL_USER,
      pass: GMAIL_APP_PASSWORD,
    },
  });

  const subject =
    quotes.length > 0
      ? `Cierre Diario SIPV (${isoDate}) — ${resumen.total_cotizaciones} cotizaciones (${resumen.total_aceptadas} aceptadas)`
      : `Cierre Diario SIPV (${isoDate}) — Sin cotizaciones nuevas hoy`;

  await transporter.sendMail({
    from: `"Servicio Integral PV C.A." <${GMAIL_USER}>`,
    to: CIERRE_DESTINATARIOS,
    subject,
    html,
    attachments,
  });

  if (cierreRecord?.id) {
    await supabaseRequest(`cierres_diarios?id=eq.${cierreRecord.id}`, {
      method: "PATCH",
      body: { enviado_correo: true },
    });
  }

  console.log(`Correo de cierre enviado a ${CIERRE_DESTINATARIOS} (adjuntos: ${attachments.length}).`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error("Error en cierre diario:", err);
    process.exit(1);
  });
}
