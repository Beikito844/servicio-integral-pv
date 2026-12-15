# Alertas Instantáneas de Cotizaciones — Servicio Integral PV C.A.

Cada vez que un cliente genera una cotización o solicita una inspección técnica en la web, el registro entra en la tabla `public.cotizaciones` de Supabase. Con la Edge Function [`notificar-cotizacion`](functions/notificar-cotizacion/index.ts), tú y tu papá reciben una alerta **en segundos** con todos los datos del cliente y un botón de **1 clic para responderle por WhatsApp** o abrir el Panel Admin.

Puedes activar **Telegram**, **Correo (Resend)** o **ambos al mismo tiempo**.

---

## Opción 1 (Recomendada y 100% gratis): Grupo privado de Telegram (tú + tu papá)

Ventaja: llega como notificación push instantánea al teléfono de los dos, sin límites, sin tarjetas y con botón directo de WhatsApp.

### Paso 1.1 — Crear el bot con `@BotFather`
1. Abre Telegram y busca **`@BotFather`** (el verificado con tilde azul).
2. Envía `/newbot`.
3. Ponle un nombre visible, por ejemplo: `Alertas Servicio Integral PV`.
4. Ponle un usuario terminado en `bot`, por ejemplo: `sipv_alertas_bot`.
5. `@BotFather` te dará un **token** parecido a `7123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxxx`.
   - Guárdalo: será tu **`TELEGRAM_BOT_TOKEN`**.

### Paso 1.2 — Crear el grupo privado y obtener el Chat ID
1. En Telegram, crea un **Nuevo Grupo** (por ejemplo: `SIPV · Cotizaciones`) y agrega a:
   - Tu papá
   - El bot que acabas de crear (`@sipv_alertas_bot`)
2. Escribe un mensaje cualquiera dentro del grupo (por ejemplo: `hola bot`).
3. Abre en tu navegador esta URL (reemplazando `TU_TOKEN` por el token real):
   ```text
   https://api.telegram.org/botTU_TOKEN/getUpdates
   ```
4. Busca en la respuesta JSON el bloque `"chat":{"id":-100...` (o `-4...`).
   - Ese número negativo completo (incluyendo el signo `-`) es tu **`TELEGRAM_CHAT_ID`**.
   - *Tip:* Si `"result":[]` sale vacío, escribe otro mensaje en el grupo o saca y vuelve a meter al bot, y recarga la página.
   - *Tip 2:* Si prefieres alertas individuales en vez de grupo, puedes colocar varios Chat IDs separados por coma (`111111,222222`).

---

## Opción 2: Correo al instante en Gmail (Resend gratis — 3.000 correos/mes)

Ventaja: recibes una ficha corporativa en tu bandeja de Gmail y la de tu papá, ideal como respaldo histórico.

1. Crea una cuenta gratis en [resend.com](https://resend.com).
2. En el menú lateral ve a **API Keys → Create API Key**, dale permiso de envío (*Sending access*) y copia la clave (`re_xxxxxxxxx`).
   - Será tu **`RESEND_API_KEY`**.
3. Define los correos destinatarios separados por coma para **`ALERT_EMAIL_TO`**:
   - Ejemplo: `beikervillarroel37@gmail.com,correo_papa@gmail.com`
   - *Nota:* Con el remitente gratuito por defecto (`onboarding@resend.dev`), Resend permite enviar al correo con el que creaste tu cuenta; si deseas enviar a múltiples correos sin restricciones, verifica un dominio propio en Resend y configura opcionalmente el secreto **`ALERT_EMAIL_FROM`** (ej. `Servicio Integral PV <alertas@tudominio.com>`).

---

## Paso 3: Configurar los Secretos en Supabase

Entra a **Supabase Dashboard → Tu Proyecto → Edge Functions → Secrets** (o usa la CLI de Supabase) y agrega los secretos del canal o canales que elegiste:

| Secreto | Requerido para | Ejemplo |
| :--- | :--- | :--- |
| `TELEGRAM_BOT_TOKEN` | Telegram | `7123456789:AAHxxxxxxxxxxxx` |
| `TELEGRAM_CHAT_ID` | Telegram | `-1001234567890` |
| `RESEND_API_KEY` | Correo (Resend) | `re_xxxxxxxxxxxxxxxxx` |
| `ALERT_EMAIL_TO` | Correo (Resend) | `beikervillarroel37@gmail.com,papa@gmail.com` |
| `ALERT_EMAIL_FROM` | Correo *(opcional)* | `Servicio Integral PV <onboarding@resend.dev>` |
| `WEBHOOK_SECRET` | Seguridad *(recomendado)* | Una clave larga inventada por ti, ej. `sipv_hook_9f8a7b6c5d` |

Si prefieres hacerlo desde la terminal con **Supabase CLI**:
```bash
supabase secrets set \
  TELEGRAM_BOT_TOKEN="7123456789:AAHxxxxxxxxxxxx" \
  TELEGRAM_CHAT_ID="-1001234567890" \
  WEBHOOK_SECRET="sipv_hook_9f8a7b6c5d"
```

---

## Paso 4: Desplegar la Edge Function `notificar-cotizacion`

### Opción A — Con Supabase CLI (más rápido)
Desde la raíz de este repositorio:
```bash
supabase login
supabase link --project-ref TU_PROJECT_REF
supabase functions deploy notificar-cotizacion --no-verify-jwt
```

### Opción B — Directo desde Supabase Dashboard (sin instalar nada)
1. Ve a **Edge Functions → Deploy a new function → Via Editor**.
2. Nómbrala exactamente: **`notificar-cotizacion`**.
3. Copia y pega todo el contenido de [`supabase/functions/notificar-cotizacion/index.ts`](functions/notificar-cotizacion/index.ts).
4. Haz clic en **Deploy function**.
5. En los ajustes (**Details / Settings**) de la función, desactiva **Enforce JWT Verification** si vas a autenticar el webhook con `WEBHOOK_SECRET` (así el Database Webhook puede llamarla sin errores `401`).

---

## Paso 5: Conectar el Database Webhook en Supabase

1. Ve a **Supabase Dashboard → Database → Webhooks → Create a new hook**.
2. Completa los campos así:
   - **Name:** `alerta_nueva_cotizacion`
   - **Table:** `public.cotizaciones`
   - **Events:** marca **únicamente `Insert`**
   - **Type:** `Supabase Edge Functions`
   - **Edge Function:** `notificar-cotizacion` (método `POST`)
3. En **HTTP Headers**, agrega:
   - `Content-Type`: `application/json`
   - *(Si configuraste `WEBHOOK_SECRET`)* `x-webhook-secret`: `tu_mismo_valor_de_WEBHOOK_SECRET`
4. Haz clic en **Create webhook**.

---

## Paso 6: Probar que funciona

### Prueba rápida con `curl` (envío directo de prueba)
```bash
curl -X POST "https://TU_PROJECT_REF.supabase.co/functions/v1/notificar-cotizacion" \
  -H "Content-Type: application/json" \
  -H "x-webhook-secret: sipv_hook_9f8a7b6c5d" \
  -d '{
    "id": 999,
    "cliente_nombre": "Prueba SIPV",
    "cliente_telefono": "0414-1184141",
    "zona": "Chacao, Caracas",
    "modalidad": "Alquiler Mensual",
    "inmueble": "Local Comercial",
    "camaras": 4,
    "tecnologia": "ColorVu 1080p",
    "grabador": "DVR de 4 canales",
    "disco_tb": 1,
    "dias_grabacion": 15,
    "extras": "UPS 600VA",
    "rango_min": 45,
    "rango_max": 65,
    "origen": "whatsapp"
  }'
```

Si todo salió bien, recibirás `{"ok":true,"channels":{...}}` y la alerta llegará en menos de 2 segundos a Telegram y/o Gmail.

### Prueba real
Entra a la web, llena una cotización de prueba y presiona WhatsApp o PDF: en segundos verás la alerta con el botón de 1 clic para responder y podrás eliminar la cotización de prueba desde `acceso.html`.
