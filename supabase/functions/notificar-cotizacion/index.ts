// =============================================================================
// Servicio Integral PV C.A. — Edge Function: notificar-cotizacion
// Disparada por Supabase Database Webhook (INSERT en public.cotizaciones)
// Envía alertas instantáneas en paralelo por Telegram Bot API y/o Resend Email.
// =============================================================================

const DEFAULT_ADMIN_PANEL_URL =
  "https://beikito844.github.io/servicio-integral-pv/acceso.html";
const FALLBACK_WHATSAPP_NUMBER = "584141184141";
const FALLBACK_WHATSAPP_URL = `https://wa.me/${FALLBACK_WHATSAPP_NUMBER}`;
const DEFAULT_EMAIL_FROM = "Servicio Integral PV <onboarding@resend.dev>";
const FETCH_TIMEOUT_MS = 10_000;

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-webhook-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export interface CotizacionRecord {
  id?: number | string | null;
  user_id?: string | null;
  cliente_nombre?: string | null;
  cliente_telefono?: string | null;
  modalidad?: string | null;
  inmueble?: string | null;
  camaras?: number | string | null;
  tecnologia?: string | null;
  ubicacion?: string | null;
  dias_grabacion?: number | string | null;
  grabador?: string | null;
  disco_tb?: number | string | null;
  extras?: string | null;
  zona?: string | null;
  rango_min?: number | string | null;
  rango_max?: number | string | null;
  origen?: string | null;
  estado?: string | null;
  notas_admin?: string | null;
  created_at?: string | null;
}

interface SupabaseWebhookPayload {
  type?: string;
  table?: string;
  schema?: string;
  record?: CotizacionRecord | null;
  old_record?: unknown;
}

export interface NormalizedQuote {
  id: string | null;
  nombre: string;
  telefono: string;
  zona: string;
  modalidad: string;
  inmueble: string;
  camarasTecnologia: string;
  ubicacion: string;
  grabador: string;
  disco: string;
  extras: string;
  rangoUsd: string;
  origenRaw: string;
  origenLabel: string;
  esInspeccion: boolean;
  fechaCaracas: string;
  whatsappUrl: string;
  hasClientPhone: boolean;
  adminPanelUrl: string;
}

export interface ChannelResult {
  configured: boolean;
  sent: boolean;
  status?: number;
  recipients?: number;
  details?: string;
  error?: string;
}

function getEnv(name: string): string {
  try {
    const denoEnv = (globalThis as { Deno?: { env?: { get(k: string): string | undefined } } })
      .Deno?.env;
    return (denoEnv?.get(name) ?? "").trim();
  } catch {
    return "";
  }
}

export function escapeHtml(input: unknown): string {
  const str = String(input ?? "");
  return str
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aBytes = enc.encode(a);
  const bBytes = enc.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

function toSafeNumber(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function cleanText(val: unknown, fallback: string): string {
  const s = String(val ?? "").trim();
  return s.length > 0 ? s : fallback;
}

export function normalizeWhatsAppPhone(rawPhone?: string | null): string | null {
  const digits = String(rawPhone ?? "").replace(/\D/g, "");
  if (!digits) return null;

  // 0058XXXXXXXXXX -> 58XXXXXXXXXX
  if (digits.startsWith("0058") && digits.length >= 13) {
    const stripped = digits.slice(2);
    return stripped.startsWith("580") && stripped.length === 13
      ? "58" + stripped.slice(3)
      : stripped;
  }

  // 5804141234567 (código país + 0 local sobrante) -> 584141234567
  if (digits.startsWith("580") && digits.length === 13) {
    return "58" + digits.slice(3);
  }

  // Ya incluye código país Venezuela (58 + 10 dígitos)
  if (digits.startsWith("58") && digits.length >= 11 && digits.length <= 13) {
    return digits;
  }

  // Formato local venezolano con 0 inicial (ej. 04141234567 / 02121234567)
  if (digits.startsWith("0") && digits.length === 11) {
    return "58" + digits.slice(1);
  }

  // Formato local venezolano sin 0 inicial (ej. 4141234567 / 2121234567)
  if (digits.length === 10 && (digits.startsWith("4") || digits.startsWith("2"))) {
    return "58" + digits;
  }

  // Otros números internacionales válidos (E.164 sin '+')
  if (digits.length >= 10 && digits.length <= 15) {
    return digits;
  }

  return null;
}

export function formatOriginLabel(origen?: string | null): string {
  const key = String(origen ?? "web").trim().toLowerCase();
  switch (key) {
    case "whatsapp":
      return "WhatsApp";
    case "pdf":
      return "Descarga PDF";
    case "inspeccion":
      return "Inspección Técnica";
    case "web":
      return "Cotizador Web";
    default:
      return cleanText(origen, "Web");
  }
}

function formatUsdNumber(amount: number): string {
  return Math.round(amount).toLocaleString("en-US");
}

export function formatUsdRange(
  rangoMin: number,
  rangoMax: number,
  modalidad: string,
): string {
  const esAlquiler = modalidad.toLowerCase().includes("alquiler");
  const suffix = esAlquiler ? "/mes" : "";

  if (rangoMin <= 0 && rangoMax <= 0) {
    return "A evaluar en inspección";
  }

  const low = Math.min(rangoMin || rangoMax, rangoMax || rangoMin);
  const high = Math.max(rangoMin, rangoMax);

  if (low === high) {
    return `$${formatUsdNumber(low)} USD${suffix}`;
  }

  return `$${formatUsdNumber(low)} – $${formatUsdNumber(high)} USD${suffix}`;
}

function formatCaracasDateTime(iso?: string | null): string {
  const parsed = iso ? new Date(iso) : new Date();
  const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  try {
    return new Intl.DateTimeFormat("es-VE", {
      timeZone: "America/Caracas",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

export function normalizeQuoteRecord(
  record: CotizacionRecord,
  adminPanelUrl = DEFAULT_ADMIN_PANEL_URL,
): NormalizedQuote {
  const id =
    record.id !== undefined && record.id !== null && String(record.id).trim() !== ""
      ? String(record.id).trim()
      : null;

  const nombre = cleanText(record.cliente_nombre, "Cliente web (sin nombre)");
  const telefono = cleanText(record.cliente_telefono, "No indicado");
  const zona = cleanText(record.zona, "Por confirmar (Caracas)");
  const modalidad = cleanText(record.modalidad, "Por confirmar");
  const inmueble = cleanText(record.inmueble, "Por confirmar");
  const tecnologia = cleanText(record.tecnologia, "Por definir");
  const ubicacion = cleanText(record.ubicacion, "");
  const camarasNum = toSafeNumber(record.camaras, 0);
  const diasGrabacion = toSafeNumber(record.dias_grabacion, 0);
  const discoTb = toSafeNumber(record.disco_tb, 0);
  const grabador = cleanText(record.grabador, "Por recomendar");
  const extras = cleanText(record.extras, "Solo sistema CCTV");
  const rangoMin = toSafeNumber(record.rango_min, 0);
  const rangoMax = toSafeNumber(record.rango_max, 0);

  const origenRaw = String(record.origen ?? "web").trim().toLowerCase() || "web";
  const origenLabel = formatOriginLabel(origenRaw);
  const esInspeccion =
    origenRaw === "inspeccion" || modalidad.toLowerCase().includes("inspecci");

  const camarasTecnologia =
    camarasNum > 0
      ? `${camarasNum} cámara${camarasNum === 1 ? "" : "s"} · ${tecnologia}${
          ubicacion && ubicacion.toLowerCase() !== "por evaluar"
            ? ` (${ubicacion})`
            : ""
        }`
      : tecnologia;

  const disco =
    discoTb > 0
      ? `${discoTb} TB${diasGrabacion > 0 ? ` (~${diasGrabacion} días)` : ""}`
      : "Por definir";

  const rangoUsd = formatUsdRange(rangoMin, rangoMax, modalidad);
  const fechaCaracas = formatCaracasDateTime(record.created_at);

  const normalizedPhone = normalizeWhatsAppPhone(record.cliente_telefono);
  let whatsappUrl = FALLBACK_WHATSAPP_URL;
  const hasClientPhone = Boolean(normalizedPhone);

  if (normalizedPhone) {
    const saludoNombre =
      record.cliente_nombre && String(record.cliente_nombre).trim()
        ? ` ${String(record.cliente_nombre).trim()}`
        : "";
    const tipoSolicitud = esInspeccion
      ? "tu solicitud de inspección técnica"
      : `tu cotización de ${modalidad}`;
    const replyText =
      `Hola${saludoNombre}, te saluda Servicio Integral PV C.A. ` +
      `Recibimos ${tipoSolicitud} para ${zona} (${rangoUsd}). ` +
      `¿Podemos coordinar los detalles contigo?`;
    whatsappUrl = `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(replyText)}`;
  }

  return {
    id,
    nombre,
    telefono,
    zona,
    modalidad,
    inmueble,
    camarasTecnologia,
    ubicacion,
    grabador,
    disco,
    extras,
    rangoUsd,
    origenRaw,
    origenLabel,
    esInspeccion,
    fechaCaracas,
    whatsappUrl,
    hasClientPhone,
    adminPanelUrl,
  };
}

export function buildTelegramHtml(q: NormalizedQuote): string {
  const badge = q.esInspeccion ? "📋" : "🔔";
  const titulo = q.esInspeccion
    ? "NUEVA INSPECCIÓN TÉCNICA"
    : "NUEVA COTIZACIÓN RECIBIDA";
  const idTag = q.id ? ` #${escapeHtml(q.id)}` : "";

  const lines = [
    `${badge} <b>${titulo}${idTag}</b>`,
    `<i>Servicio Integral PV C.A.</i>`,
    ``,
    `👤 <b>Cliente:</b> ${escapeHtml(q.nombre)}`,
    `📞 <b>Teléfono:</b> ${escapeHtml(q.telefono)}`,
    `📍 <b>Zona:</b> ${escapeHtml(q.zona)}`,
    `📥 <b>Origen:</b> ${escapeHtml(q.origenLabel)}`,
    ``,
    `💼 <b>Modalidad:</b> ${escapeHtml(q.modalidad)}`,
    `🏢 <b>Inmueble:</b> ${escapeHtml(q.inmueble)}`,
    `📷 <b>Cámaras / Tec.:</b> ${escapeHtml(q.camarasTecnologia)}`,
    `💾 <b>Grabador:</b> ${escapeHtml(q.grabador)}`,
    `🗄️ <b>Disco:</b> ${escapeHtml(q.disco)}`,
    `➕ <b>Extras:</b> ${escapeHtml(q.extras)}`,
    `💵 <b>Rango estimado:</b> <b>${escapeHtml(q.rangoUsd)}</b>`,
    ``,
    `🕒 <i>${escapeHtml(q.fechaCaracas)} (Caracas)</i>`,
  ];

  return lines.join("\n");
}

async function sendTelegramAlert(q: NormalizedQuote): Promise<ChannelResult> {
  const token = getEnv("TELEGRAM_BOT_TOKEN");
  const rawChatIds = getEnv("TELEGRAM_CHAT_ID");

  if (!token || !rawChatIds) {
    return {
      configured: false,
      sent: false,
      details: "TELEGRAM_BOT_TOKEN o TELEGRAM_CHAT_ID no configurados",
    };
  }

  const chatIds = rawChatIds
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

  if (chatIds.length === 0) {
    return {
      configured: false,
      sent: false,
      details: "TELEGRAM_CHAT_ID está vacío",
    };
  }

  const text = buildTelegramHtml(q);
  const waButtonLabel = q.hasClientPhone
    ? "💬 Responder por WhatsApp"
    : "💬 Abrir WhatsApp SIPV";

  const replyMarkup = {
    inline_keyboard: [
      [
        { text: waButtonLabel, url: q.whatsappUrl },
        { text: "📊 Panel Admin", url: q.adminPanelUrl },
      ],
    ],
  };

  const apiUrl = `https://api.telegram.org/bot${token}/sendMessage`;
  const errors: string[] = [];
  let lastStatus = 200;
  let successCount = 0;

  for (const chatId of chatIds) {
    try {
      const resp = await fetch(apiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: "HTML",
          disable_web_page_preview: true,
          reply_markup: replyMarkup,
        }),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });

      lastStatus = resp.status;
      if (!resp.ok) {
        const bodyText = await resp.text().catch(() => "");
        errors.push(`chat ${chatId}: HTTP ${resp.status} ${bodyText.slice(0, 180)}`);
      } else {
        successCount++;
      }
    } catch (err) {
      lastStatus = 500;
      errors.push(
        `chat ${chatId}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  if (errors.length > 0 && successCount === 0) {
    return {
      configured: true,
      sent: false,
      status: lastStatus,
      recipients: chatIds.length,
      error: errors.join(" | "),
    };
  }

  return {
    configured: true,
    sent: successCount > 0,
    status: lastStatus,
    recipients: successCount,
    ...(errors.length > 0 ? { error: errors.join(" | ") } : {}),
  };
}

export function buildEmailSubject(q: NormalizedQuote): string {
  const tipo = q.esInspeccion ? "Nueva Inspección" : "Nueva Cotización";
  const idPart = q.id ? ` #${q.id}` : "";
  return `[SIPV] ${tipo}${idPart} · ${q.nombre} (${q.zona}) · ${q.rangoUsd}`;
}

export function buildEmailText(q: NormalizedQuote): string {
  const idPart = q.id ? ` #${q.id}` : "";
  return [
    `SERVICIO INTEGRAL PV C.A. — ${q.esInspeccion ? "NUEVA INSPECCIÓN" : "NUEVA COTIZACIÓN"}${idPart}`,
    ``,
    `Cliente: ${q.nombre}`,
    `Teléfono: ${q.telefono}`,
    `Zona: ${q.zona}`,
    `Origen: ${q.origenLabel}`,
    `Modalidad: ${q.modalidad}`,
    `Inmueble: ${q.inmueble}`,
    `Cámaras / Tecnología: ${q.camarasTecnologia}`,
    `Grabador: ${q.grabador}`,
    `Disco: ${q.disco}`,
    `Extras: ${q.extras}`,
    `Rango estimado: ${q.rangoUsd}`,
    `Fecha (Caracas): ${q.fechaCaracas}`,
    ``,
    `Responder por WhatsApp: ${q.whatsappUrl}`,
    `Abrir Panel Admin: ${q.adminPanelUrl}`,
  ].join("\n");
}

export function buildEmailHtml(q: NormalizedQuote): string {
  const idTag = q.id ? ` #${escapeHtml(q.id)}` : "";
  const heading = q.esInspeccion
    ? `Nueva Inspección Técnica${idTag}`
    : `Nueva Cotización Recibida${idTag}`;
  const waBtnText = q.hasClientPhone
    ? "Responder al cliente por WhatsApp"
    : "Abrir WhatsApp de SIPV";

  const rows: Array<[string, string]> = [
    ["Cliente", q.nombre],
    ["Teléfono", q.telefono],
    ["Zona", q.zona],
    ["Modalidad", q.modalidad],
    ["Inmueble", q.inmueble],
    ["Cámaras / Tecnología", q.camarasTecnologia],
    ["Grabador", q.grabador],
    ["Disco duro", q.disco],
    ["Extras", q.extras],
    ["Origen", q.origenLabel],
  ];

  const tableRowsHtml = rows
    .map(
      ([label, value], idx) => `
      <tr style="background-color:${idx % 2 === 0 ? "#ffffff" : "#f8fafc"};">
        <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:13px;font-weight:600;width:38%;vertical-align:top;">
          ${escapeHtml(label)}
        </td>
        <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:14px;vertical-align:top;">
          ${escapeHtml(value)}
        </td>
      </tr>`,
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(heading)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f1f5f9;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
          <tr>
            <td style="background-color:#0b2545;padding:22px 24px;">
              <div style="color:#93c5fd;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">
                Servicio Integral PV C.A. · Alerta Instantánea
              </div>
              <h1 style="margin:6px 0 0;color:#ffffff;font-size:21px;line-height:1.3;font-weight:700;">
                ${heading}
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 24px 8px;">
              <div style="background-color:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:14px 16px;">
                <div style="color:#1e40af;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;">
                  Rango estimado (${escapeHtml(q.modalidad)})
                </div>
                <div style="color:#0b2545;font-size:22px;font-weight:800;margin-top:4px;">
                  ${escapeHtml(q.rangoUsd)}
                </div>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:12px 24px 16px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
                ${tableRowsHtml}
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:8px 24px 24px;text-align:center;">
              <a href="${escapeHtml(q.whatsappUrl)}" target="_blank" rel="noopener noreferrer"
                 style="display:inline-block;background-color:#16a34a;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 20px;border-radius:8px;margin:4px 6px;">
                ${escapeHtml(waBtnText)}
              </a>
              <a href="${escapeHtml(q.adminPanelUrl)}" target="_blank" rel="noopener noreferrer"
                 style="display:inline-block;background-color:#0b2545;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 20px;border-radius:8px;margin:4px 6px;">
                Abrir Panel Admin
              </a>
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:14px 24px;color:#64748b;font-size:12px;text-align:center;">
              Registrada el ${escapeHtml(q.fechaCaracas)} (hora de Caracas) · Panel:
              <a href="${escapeHtml(q.adminPanelUrl)}" style="color:#1d4ed8;text-decoration:none;">acceso.html</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function sendResendEmailAlert(q: NormalizedQuote): Promise<ChannelResult> {
  const apiKey = getEnv("RESEND_API_KEY");
  const rawRecipients = getEnv("ALERT_EMAIL_TO");
  const from = getEnv("ALERT_EMAIL_FROM") || DEFAULT_EMAIL_FROM;

  if (!apiKey || !rawRecipients) {
    return {
      configured: false,
      sent: false,
      details: "RESEND_API_KEY o ALERT_EMAIL_TO no configurados",
    };
  }

  const recipients = rawRecipients
    .split(",")
    .map((email) => email.trim())
    .filter(Boolean);

  if (recipients.length === 0) {
    return {
      configured: false,
      sent: false,
      details: "ALERT_EMAIL_TO está vacío",
    };
  }

  try {
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: recipients,
        subject: buildEmailSubject(q),
        html: buildEmailHtml(q),
        text: buildEmailText(q),
      }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (!resp.ok) {
      const bodyText = await resp.text().catch(() => "");
      return {
        configured: true,
        sent: false,
        status: resp.status,
        recipients: recipients.length,
        error: `HTTP ${resp.status} ${bodyText.slice(0, 220)}`,
      };
    }

    return {
      configured: true,
      sent: true,
      status: resp.status,
      recipients: recipients.length,
    };
  } catch (err) {
    return {
      configured: true,
      sent: false,
      status: 500,
      recipients: recipients.length,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

export async function handleRequest(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (req.method !== "POST") {
    return jsonResponse({ ok: false, error: "Method Not Allowed" }, 405);
  }

  // Verificación opcional de seguridad mediante secreto compartido en header
  const expectedSecret = getEnv("WEBHOOK_SECRET");
  if (expectedSecret) {
    const providedSecret = (req.headers.get("x-webhook-secret") ?? "").trim();
    if (!providedSecret || !timingSafeEqual(providedSecret, expectedSecret)) {
      return jsonResponse({ ok: false, error: "Unauthorized" }, 401);
    }
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return jsonResponse({ ok: false, error: "Invalid JSON payload" }, 400);
  }

  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    return jsonResponse({ ok: false, error: "Payload must be a JSON object" }, 400);
  }

  // Soporta formato Supabase Database Webhook ({ type: "INSERT", table: "cotizaciones", record: {...} })
  // y también un objeto directo de cotización para pruebas manuales.
  let record: CotizacionRecord;
  const maybeWebhook = rawBody as SupabaseWebhookPayload;

  if ("record" in maybeWebhook) {
    const eventType = String(maybeWebhook.type ?? "INSERT").toUpperCase();
    if (eventType !== "INSERT") {
      return jsonResponse({
        ok: true,
        skipped: true,
        reason: `Evento ${eventType} ignorado (solo se notifica INSERT)`,
      });
    }
    if (!maybeWebhook.record || typeof maybeWebhook.record !== "object") {
      return jsonResponse(
        { ok: false, error: "Missing or invalid 'record' in webhook payload" },
        400,
      );
    }
    record = maybeWebhook.record;
  } else {
    record = rawBody as CotizacionRecord;
  }

  const adminPanelUrl = getEnv("ADMIN_PANEL_URL") || DEFAULT_ADMIN_PANEL_URL;
  const quote = normalizeQuoteRecord(record, adminPanelUrl);

  const [telegram, email] = await Promise.all([
    sendTelegramAlert(quote),
    sendResendEmailAlert(quote),
  ]);

  const configuredChannels = [telegram, email].filter((c) => c.configured);
  const failedChannels = configuredChannels.filter((c) => !c.sent);
  const sentChannels = configuredChannels.filter((c) => c.sent);

  if (configuredChannels.length === 0) {
    console.warn(
      "[notificar-cotizacion] Ningún canal configurado (Telegram ni Resend).",
    );
    return jsonResponse(
      {
        ok: false,
        quote_id: quote.id,
        warning:
          "Ningún canal de notificación está configurado. Define secretos de Telegram y/o Resend en Supabase.",
        channels: { telegram, email },
      },
      200,
    );
  }

  if (failedChannels.length > 0) {
    console.error("[notificar-cotizacion] Fallo en canal(es):", {
      quote_id: quote.id,
      telegram: telegram.error ?? (telegram.sent ? "ok" : "skip"),
      email: email.error ?? (email.sent ? "ok" : "skip"),
    });
  }

  const ok = sentChannels.length > 0 && failedChannels.length === 0;
  const httpStatus = sentChannels.length === 0 ? 502 : 200;

  return jsonResponse(
    {
      ok,
      quote_id: quote.id,
      channels: {
        telegram,
        email,
      },
    },
    httpStatus,
  );
}

// Punto de entrada estándar para Supabase Edge Functions (Deno)
if (
  typeof (globalThis as { Deno?: { serve?: (h: (req: Request) => Response | Promise<Response>) => unknown } })
    .Deno?.serve === "function"
) {
  (
    globalThis as unknown as {
      Deno: { serve: (h: (req: Request) => Response | Promise<Response>) => unknown };
    }
  ).Deno.serve(handleRequest);
}
