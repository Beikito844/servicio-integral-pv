/**
 * Servicio Integral PV C.A. — Consulta de Garantía y Próximo Mantenimiento sin contraseña
 *
 * Consulta el RPC seguro `public.consultar_garantia_por_codigo(p_codigo)` en Supabase,
 * el cual devuelve únicamente información pública no sensible (sin PII).
 * Si el usuario prueba el código de ejemplo `SIPV-001` y la función SQL aún no está
 * desplegada en Supabase (ej. PGRST202), muestra una vista previa claramente etiquetada.
 */
(function () {
  "use strict";

  const WA_FALLBACK_NUMBER = "584141184141";
  const EXAMPLE_CODE = "SIPV-001";
  const MAINT_SOON_DAYS = 30;

  const WA_ICON_SVG =
    '<svg width="18" height="18" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">' +
    '<path d="M16.04 2.67c-7.35 0-13.33 5.98-13.33 13.33 0 2.35.61 4.65 1.78 6.67L2.6 29.53l7.03-1.84a13.28 13.28 0 0 0 6.41 1.64h.01c7.35 0 13.33-5.98 13.33-13.33 0-3.56-1.39-6.91-3.91-9.43a13.26 13.26 0 0 0-9.43-3.9zm0 24.41h-.01a11.04 11.04 0 0 1-5.63-1.54l-.4-.24-4.17 1.09 1.11-4.07-.26-.42a11.03 11.03 0 0 1-1.7-5.9c0-6.11 4.97-11.08 11.09-11.08 2.96 0 5.74 1.15 7.83 3.25a11.02 11.02 0 0 1 3.25 7.83c0 6.11-4.97 11.08-11.11 11.08zm6.08-8.3c-.33-.17-1.97-.97-2.28-1.08-.31-.11-.53-.17-.75.17-.22.33-.86 1.08-1.06 1.3-.19.22-.39.25-.72.08-.33-.17-1.41-.52-2.68-1.65-.99-.88-1.66-1.97-1.85-2.3-.19-.33-.02-.51.15-.68.15-.15.33-.39.5-.58.17-.19.22-.33.33-.56.11-.22.06-.42-.03-.58-.08-.17-.75-1.81-1.03-2.47-.27-.65-.55-.56-.75-.57h-.64c-.22 0-.58.08-.89.42-.31.33-1.17 1.14-1.17 2.78 0 1.64 1.19 3.22 1.36 3.45.17.22 2.35 3.59 5.69 5.03.8.34 1.42.55 1.9.7.8.25 1.53.22 2.11.13.64-.1 1.97-.81 2.25-1.58.28-.78.28-1.45.19-1.58-.08-.14-.31-.22-.64-.39z"/>' +
    "</svg>";

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function buildWhatsAppUrl(message) {
    const number =
      typeof NEGOCIO_CONFIG !== "undefined" && NEGOCIO_CONFIG && NEGOCIO_CONFIG.whatsappNumero
        ? NEGOCIO_CONFIG.whatsappNumero
        : WA_FALLBACK_NUMBER;
    return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
  }

  function toIsoDate(dateObj) {
    const year = dateObj.getFullYear();
    const month = String(dateObj.getMonth() + 1).padStart(2, "0");
    const day = String(dateObj.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function parseIsoDateLocal(iso) {
    if (!iso || typeof iso !== "string") return null;
    const trimmed = iso.trim();
    const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0);
    }
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  function formatDateEs(iso) {
    const d = parseIsoDateLocal(iso);
    if (!d) return "Por definir";
    return d.toLocaleDateString("es-VE", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }

  function daysUntil(iso) {
    const target = parseIsoDateLocal(iso);
    if (!target) return null;
    const now = new Date();
    const todayNoon = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);
    const targetNoon = new Date(target.getFullYear(), target.getMonth(), target.getDate(), 12, 0, 0);
    return Math.round((targetNoon.getTime() - todayNoon.getTime()) / 86400000);
  }

  function normalizeCodeInput(raw) {
    return String(raw || "")
      .trim()
      .replace(/[\s_]+/g, "-")
      .toUpperCase();
  }

  function isExampleCode(normalizedCode) {
    return /^(?:SIPV-(?:20\d{2}-)?)?#?0*1$/.test(normalizedCode);
  }

  function isRpcUnavailableError(error) {
    if (!error) return false;
    const code = String(error.code || "").toUpperCase();
    const msg = String(error.message || "") + " " + String(error.details || "");
    return (
      code === "PGRST202" ||
      code === "42883" ||
      code === "42501" ||
      /could not find the function|does not exist|schema cache|failed to fetch|networkerror/i.test(msg)
    );
  }

  function buildExampleRecord() {
    const now = new Date();
    const installed = new Date(now.getFullYear(), now.getMonth() - 6, now.getDate());
    const warrantyEnd = new Date(now.getFullYear(), now.getMonth() + 6, now.getDate());
    const nextMaint = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 14);

    return {
      codigo: EXAMPLE_CODE,
      cliente_etiqueta: "Res. Parque Ávila",
      modalidad: "Alquiler Mensual",
      zona: "Chacao, Caracas",
      equipos_resumen: "8 Cámaras IP 4MP + NVR 8CH + Disco 4TB + Respaldo UPS 1000VA",
      fecha_instalacion: toIsoDate(installed),
      garantia_hasta: toIsoDate(warrantyEnd),
      proximo_mantenimiento: toIsoDate(nextMaint),
      estado: "activa",
    };
  }

  function resolveWarrantyBadge(record) {
    const diff = daysUntil(record.garantia_hasta);
    if (diff !== null) {
      if (diff >= 0) {
        return {
          label: "Garantía vigente",
          modifier: "warranty-badge--active",
          subNote: diff === 0 ? "Vence hoy" : `Vigente · ${diff} ${diff === 1 ? "día" : "días"} restantes`,
        };
      }
      const overdueDays = Math.abs(diff);
      return {
        label: "Garantía vencida",
        modifier: "warranty-badge--expired",
        subNote: `Venció hace ${overdueDays} ${overdueDays === 1 ? "día" : "días"}`,
      };
    }

    if (record.estado === "pausada") {
      return {
        label: "Servicio en pausa",
        modifier: "warranty-badge--expired",
        subNote: "Consultar reactivación",
      };
    }

    return {
      label: "Sistema activo",
      modifier: "warranty-badge--system",
      subNote: "Cobertura según plan contratado",
    };
  }

  function resolveMaintenanceChip(record) {
    if (!record.proximo_mantenimiento) {
      return {
        dateText: "Por programar",
        modifier: "",
        hint: "Agenda cuando gustes",
      };
    }

    const diff = daysUntil(record.proximo_mantenimiento);
    const dateText = formatDateEs(record.proximo_mantenimiento);

    if (diff === null) {
      return { dateText, modifier: "", hint: "" };
    }

    if (diff < 0) {
      const daysAgo = Math.abs(diff);
      return {
        dateText,
        modifier: "warranty-date-chip--overdue",
        hint: `Pendiente · vencido hace ${daysAgo} ${daysAgo === 1 ? "día" : "días"}`,
      };
    }

    if (diff === 0) {
      return {
        dateText,
        modifier: "warranty-date-chip--soon",
        hint: "Programado para hoy",
      };
    }

    if (diff <= MAINT_SOON_DAYS) {
      return {
        dateText,
        modifier: "warranty-date-chip--soon",
        hint: `Próximo · en ${diff} ${diff === 1 ? "día" : "días"}`,
      };
    }

    return {
      dateText,
      modifier: "",
      hint: "Al día",
    };
  }

  function formatOperationalState(estado) {
    switch (String(estado || "").toLowerCase()) {
      case "mantenimiento_pendiente":
        return "Mantenimiento sugerido";
      case "pausada":
        return "Servicio pausado";
      case "activa":
      default:
        return "Sistema operativo";
    }
  }

  function renderResult(container, record, options) {
    const isPreview = Boolean(options && options.isPreview);
    const previewReason = (options && options.previewReason) || "";

    const codigo = record.codigo || EXAMPLE_CODE;
    const equipos = record.equipos_resumen || "Sistema CCTV instalado por Servicio Integral PV C.A.";
    const modalidad = record.modalidad || "Servicio integral";
    const zona = record.zona || "Caracas";
    const clienteEtiqueta = record.cliente_etiqueta || "";
    const estadoLabel = formatOperationalState(record.estado);

    const warrantyBadge = resolveWarrantyBadge(record);
    const maintChip = resolveMaintenanceChip(record);

    const waMessage =
      `Hola Servicio Integral PV C.A., consulté mi certificado ${codigo}` +
      (equipos ? ` (${equipos})` : "") +
      " y deseo coordinar un mantenimiento preventivo o revisión técnica.";
    const waHref = buildWhatsAppUrl(waMessage);

    const previewBannerHtml = isPreview
      ? `
        <div class="warranty-preview-banner" role="status">
          <span class="warranty-preview-dot" aria-hidden="true"></span>
          <span>
            <strong>Vista previa de ejemplo (${escapeHtml(codigo)})</strong>
            ${previewReason ? ` · ${escapeHtml(previewReason)}` : " · Demostración interactiva del certificado digital."}
          </span>
        </div>
      `
      : "";

    const clientTagHtml = clienteEtiqueta
      ? `<span class="warranty-meta-pill">${escapeHtml(clienteEtiqueta)}</span>`
      : "";

    container.classList.remove("is-hidden");
    container.innerHTML = `
      <article class="warranty-result-card">
        ${previewBannerHtml}

        <div class="warranty-result-top">
          <div class="warranty-code-group">
            <span class="warranty-code-badge">${escapeHtml(codigo)}</span>
            <span class="warranty-state-text">${escapeHtml(estadoLabel)}</span>
          </div>
          <span class="warranty-badge ${warrantyBadge.modifier}">${escapeHtml(warrantyBadge.label)}</span>
        </div>

        <div class="warranty-summary">
          <span class="warranty-summary-label">Sistema instalado</span>
          <h3 class="warranty-summary-title">${escapeHtml(equipos)}</h3>
          <div class="warranty-meta">
            ${clientTagHtml}
            <span class="warranty-meta-pill">${escapeHtml(modalidad)}</span>
            <span class="warranty-meta-pill">${escapeHtml(zona)}</span>
          </div>
        </div>

        <div class="warranty-dates-grid">
          <div class="warranty-date-chip">
            <span class="warranty-date-label">Instalado</span>
            <strong class="warranty-date-value">${escapeHtml(formatDateEs(record.fecha_instalacion))}</strong>
            <span class="warranty-date-hint">Fecha de puesta en marcha</span>
          </div>

          <div class="warranty-date-chip">
            <span class="warranty-date-label">Garantía hasta</span>
            <strong class="warranty-date-value">${escapeHtml(formatDateEs(record.garantia_hasta))}</strong>
            <span class="warranty-date-hint">${escapeHtml(warrantyBadge.subNote)}</span>
          </div>

          <div class="warranty-date-chip ${maintChip.modifier}">
            <span class="warranty-date-label">Próximo mantenimiento</span>
            <strong class="warranty-date-value">${escapeHtml(maintChip.dateText)}</strong>
            <span class="warranty-date-hint">${escapeHtml(maintChip.hint)}</span>
          </div>
        </div>

        <div class="warranty-actions">
          <a
            href="${escapeHtml(waHref)}"
            target="_blank"
            rel="noopener noreferrer"
            class="btn btn-pill btn-whatsapp warranty-wa-btn"
          >
            ${WA_ICON_SVG}
            <span>Coordinar mantenimiento por WhatsApp</span>
          </a>
          <a href="acceso.html" class="btn btn-pill btn-hero-soft warranty-portal-btn">
            Abrir Portal de Clientes
          </a>
        </div>
      </article>
    `;
  }

  function renderMessage(container, opts) {
    const title = opts.title || "No encontramos ese código";
    const description = opts.description || "";
    const waText =
      opts.waText ||
      "Hola Servicio Integral PV C.A., quisiera solicitar el código de mi certificado de garantía.";
    const showWa = opts.showWa !== false;
    const tone = opts.tone || "neutral";

    container.classList.remove("is-hidden");
    container.innerHTML = `
      <div class="warranty-empty warranty-empty--${escapeHtml(tone)}" role="status">
        <div class="warranty-empty-body">
          <h3 class="warranty-empty-title">${escapeHtml(title)}</h3>
          <p class="warranty-empty-desc">${escapeHtml(description)}</p>
        </div>
        ${
          showWa
            ? `
          <div class="warranty-empty-actions">
            <a
              href="${escapeHtml(buildWhatsAppUrl(waText))}"
              target="_blank"
              rel="noopener noreferrer"
              class="btn btn-pill btn-whatsapp btn-sm"
            >
              ${WA_ICON_SVG}
              <span>Solicitar mi código por WhatsApp</span>
            </a>
          </div>
        `
            : ""
        }
      </div>
    `;
  }

  function setLoadingState(submitBtn, isLoading) {
    if (!submitBtn) return;
    submitBtn.disabled = isLoading;
    submitBtn.classList.toggle("is-loading", isLoading);
    const label = submitBtn.querySelector(".warranty-btn-label");
    if (label) {
      label.textContent = isLoading ? "Consultando..." : "Consultar estado";
    }
  }

  function initWarrantyLookup() {
    const form = document.getElementById("warranty-lookup-form");
    const input = document.getElementById("warranty-code-input");
    const submitBtn = document.getElementById("warranty-submit-btn");
    const exampleBtn = document.getElementById("warranty-example-btn");
    const resultEl = document.getElementById("warranty-result");

    if (!form || !input || !resultEl) return;

    async function performLookup(rawCode, options) {
      const fromExampleChip = Boolean(options && options.fromExampleChip);
      const normalized = normalizeCodeInput(rawCode);

      if (!normalized) {
        renderMessage(resultEl, {
          title: "Ingresa un código de certificado",
          description:
            "Escribe el código impreso en tu constancia de instalación (por ejemplo, SIPV-001) o presiona «Probar ejemplo: SIPV-001».",
          showWa: false,
          tone: "info",
        });
        input.focus();
        return;
      }

      input.value = normalized;
      setLoadingState(submitBtn, true);

      try {
        const sb = typeof getSupabaseClient === "function" ? getSupabaseClient() : null;

        if (!sb) {
          if (isExampleCode(normalized)) {
            renderResult(resultEl, buildExampleRecord(), {
              isPreview: true,
              previewReason: "Modo demostración local sin conexión al servidor.",
            });
          } else {
            renderMessage(resultEl, {
              title: `No pudimos verificar ${normalized} en este momento`,
              description:
                "El servicio de consulta en línea no está disponible desde tu conexión actual. Escríbenos por WhatsApp y te confirmamos tu garantía al instante.",
              waText: `Hola Servicio Integral PV C.A., intenté consultar el código ${normalized} en la web y quisiera verificar el estado de mi garantía y próximo mantenimiento.`,
              tone: "warning",
            });
          }
          return;
        }

        const { data, error } = await sb.rpc("consultar_garantia_por_codigo", {
          p_codigo: normalized,
        });

        if (error) {
          if (isRpcUnavailableError(error) && isExampleCode(normalized)) {
            renderResult(resultEl, buildExampleRecord(), {
              isPreview: true,
              previewReason: "Los códigos reales se activan automáticamente al ejecutar la función en Supabase.",
            });
            return;
          }

          if (isRpcUnavailableError(error)) {
            renderMessage(resultEl, {
              title: `Consulta en sincronización para ${normalized}`,
              description:
                "Aún estamos sincronizando el buscador automático para este código. Puedes confirmarlo directamente con nuestro equipo técnico por WhatsApp.",
              waText: `Hola Servicio Integral PV C.A., quiero verificar el estado de garantía y próximo mantenimiento del código ${normalized}.`,
              tone: "warning",
            });
            return;
          }

          throw error;
        }

        const record = Array.isArray(data) ? data[0] : data;

        if (record && typeof record === "object" && (record.codigo || record.equipos_resumen)) {
          renderResult(resultEl, record, { isPreview: false });
          return;
        }

        if (fromExampleChip && isExampleCode(normalized)) {
          renderResult(resultEl, buildExampleRecord(), {
            isPreview: true,
            previewReason: "Ejemplo ilustrativo mientras registras tu primera instalación real.",
          });
          return;
        }

        renderMessage(resultEl, {
          title: `No encontramos el código ${normalized}`,
          description:
            "Verifica que esté escrito tal como aparece en tu certificado (ej. SIPV-001). Si no tienes tu código a la mano, solicítalo por WhatsApp en segundos.",
          waText: `Hola Servicio Integral PV C.A., intenté consultar el código ${normalized} en la web y no aparece. ¿Me podrían indicar mi código de certificado de garantía?`,
          tone: "neutral",
        });
      } catch (err) {
        if (isExampleCode(normalized)) {
          renderResult(resultEl, buildExampleRecord(), {
            isPreview: true,
            previewReason: "Vista previa temporal por error de conexión.",
          });
        } else {
          renderMessage(resultEl, {
            title: "Error de conexión al consultar",
            description:
              "No pudimos comunicarnos con el servidor de certificados. Intenta de nuevo en unos segundos o consúltanos directamente por WhatsApp.",
            waText: `Hola Servicio Integral PV C.A., quisiera consultar la garantía y próximo mantenimiento de mi sistema (código ${normalized}).`,
            tone: "warning",
          });
        }
      } finally {
        setLoadingState(submitBtn, false);
      }
    }

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      performLookup(input.value, { fromExampleChip: false });
    });

    if (exampleBtn) {
      exampleBtn.addEventListener("click", () => {
        const sampleCode = exampleBtn.getAttribute("data-code") || EXAMPLE_CODE;
        input.value = sampleCode;
        performLookup(sampleCode, { fromExampleChip: true });
      });
    }

    // Permite enlaces directos desde certificados o QR: servicios.html?codigo=SIPV-001#consulta-garantia
    try {
      const params = new URLSearchParams(window.location.search);
      const urlCode = params.get("codigo");
      if (urlCode) {
        input.value = normalizeCodeInput(urlCode);
        performLookup(urlCode, { fromExampleChip: false });
      }
    } catch (_) {
      // Ignora si URLSearchParams no está disponible
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initWarrantyLookup);
  } else {
    initWarrantyLookup();
  }
})();
