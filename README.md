# Servicio Integral PV C.A. — Sitio Web Oficial, PWA y Portal de Clientes

Sitio web multipágina (*Mobile-First*), **Aplicación Web Instalable (PWA)** y portal privado con **Supabase** para **Servicio Integral PV C.A.** (Caracas, Venezuela) — Soluciones integrales de seguridad electrónica en **Alquiler Mensual**, **Financiamiento** y **Suministro e Instalación** de cámaras CCTV (HD, IP, PTZ, Full Color), control de acceso biométrico, cercos eléctricos, centros de monitoreo y mantenimiento preventivo con respaldo UPS.

🌐 **Sitio en vivo:** https://beikito844.github.io/servicio-integral-pv/

## Estructura del proyecto

```text
servicio-integral-pv/
├── index.html             # Portada con radar arquitectónico, métricas y Asistente rápido 3 clics
├── servicios.html         # Catálogo de servicios, metodología y Consulta de Garantía sin login
├── paquetes.html          # Paquetes referenciales en USD (Hogar, Negocio, Mantenimiento)
├── cotizador.html         # Cotizador interactivo en USD, descarga PDF y Calculadora de Autonomía UPS
├── trabajos.html          # Galería real con Lightbox, comparador Antes/Después e IR vs Full Color
├── faq.html               # Preguntas frecuentes (Venezuela / Caracas) con datos estructurados JSON-LD
├── nosotros.html          # Equipo técnico, cobertura en Caracas y solicitud de inspección técnica
├── acceso.html            # Login/Registro, Portal de Clientes y Panel Administrador Pro
├── legal.html             # Privacidad y condiciones de uso
├── 404.html               # Página de error personalizada
├── manifest.json          # Manifiesto PWA instalable (Android / iOS / PC)
├── sw.js                  # Service Worker Network-First para shell de la PWA
├── css/
│   └── styles.css         # Sistema de diseño Apple Minimal (Claro) ↔ Aurora Futurista (Nocturno)
├── js/
│   ├── app.js             # Precios editables, cotizador, calculadora UPS, PDF, galería, tema y PWA
│   ├── portal.js          # Auth Supabase, Portal de Clientes, Admin Pro, Excel (.xlsx) a color y PDF
│   ├── garantia.js        # Consulta pública de garantía y próximo mantenimiento por código SIPV-XXX
│   └── supabase-config.js # Credenciales públicas y cliente singleton de Supabase
├── supabase/
│   └── schema.sql         # Tablas, políticas RLS, rol admin y RPC pública de consulta de garantía
├── assets/                # Logos HD (claro/nocturno), iconos PWA y fotografías reales optimizadas
├── robots.txt
└── sitemap.xml
```

## Funcionalidades principales

- **Diseño adaptable Claro / Nocturno sin lag:** cambio instantáneo con logos HD dinámicos alineados al píxel (`assets/logo.png` y `assets/logo-dark.png`).
- **Asistente rápido "¿Qué sistema necesito?" (3 clics):** recomienda la configuración ideal y abre el cotizador preconfigurado automáticamente.
- **Cotizador interactivo + Calculadora de Autonomía UPS:** calcula rangos en USD, disco recomendado, horas de respaldo ante cortes eléctricos y genera cotización formal en **PDF** o mensaje directo a **WhatsApp**.
- **Comparadores interactivos en Trabajos:** deslizador **Antes / Después** de rack y comparador **Visión Nocturna IR vs. Full Color**.
- **Consulta de Garantía y Mantenimiento sin contraseña:** los clientes ingresan su código `SIPV-XXX` en `servicios.html` para consultar vigencia de garantía y próximo mantenimiento (mediante función segura `SECURITY DEFINER` en Supabase).
- **Portal de Clientes y Panel Administrador Pro (`acceso.html`):**
  - Autenticación con contraseñas cifradas (bcrypt gestionado por Supabase Auth).
  - KPIs en tiempo real, filtros por estado, alertas de mantenimiento por vencer y seguimiento en 1 clic por WhatsApp.
  - Exportación a **Excel nativo (`.xlsx`)** con banner corporativo, secciones a color, filas cebra, semáforo de estados y totales USD.
  - Generación de **Certificado de Instalación y Garantía en PDF A4** con código `SIPV-XXX`.
- **PWA instalable:** se puede añadir a la pantalla de inicio en celular o PC para abrir el cotizador o panel admin como app nativa.

## Cómo actualizar precios y datos de contacto

Abre `js/app.js` y edita el objeto `NEGOCIO_CONFIG` al inicio del archivo:
- `paquetes`: precios referenciales en USD (`hogar4`, `negocio8`, `mantenimiento`).
- `cotizador`: tarifas unitarias de alquiler mensual, financiamiento, suministro e instalación, grabadores, discos duros y adicionales.
- `whatsappNumero`: número oficial de atención por WhatsApp.

## Publicación en GitHub Pages

El proyecto se despliega automáticamente desde la rama `main` (`/ root`) mediante GitHub Pages.