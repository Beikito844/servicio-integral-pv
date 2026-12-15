-- =============================================================================
-- Servicio Integral PV C.A. — Esquema de Base de Datos y Seguridad (Supabase)
-- Ejecuta este script completo en: Supabase Dashboard -> SQL Editor -> New Query
-- =============================================================================

-- 1. Tabla de perfiles (vinculada a auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text not null default '',
  phone text default '',
  zone text default '',
  role text not null default 'cliente' check (role in ('cliente', 'admin')),
  created_at timestamptz not null default now()
);

-- Función auxiliar para verificar si el usuario autenticado es administrador
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
  );
$$;

-- Trigger: crear perfil automáticamente al registrarse un nuevo usuario
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, phone, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    coalesce(new.raw_user_meta_data->>'phone', ''),
    case
      when lower(coalesce(new.email, '')) = 'beikervillarroel37@gmail.com' then 'admin'
      else 'cliente'
    end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 2. Tabla de cotizaciones (registro automático desde el cotizador web)
create table if not exists public.cotizaciones (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null,
  cliente_nombre text default '',
  cliente_telefono text default '',
  modalidad text not null,
  inmueble text not null,
  camaras integer not null,
  tecnologia text not null,
  ubicacion text not null,
  dias_grabacion integer not null,
  grabador text not null,
  disco_tb integer not null,
  extras text default 'Solo sistema CCTV',
  zona text default 'Por confirmar (Caracas)',
  rango_min integer not null,
  rango_max integer not null,
  origen text default 'web',
  estado text not null default 'pendiente' check (estado in ('pendiente', 'contactado', 'cerrado', 'descartado')),
  notas_admin text default '',
  created_at timestamptz not null default now()
);

-- 3. Tabla de instalaciones / cartera de clientes y mantenimientos
create table if not exists public.instalaciones (
  id bigint generated always as identity primary key,
  client_user_id uuid references auth.users (id) on delete set null,
  client_email text default '',
  cliente_nombre text not null,
  cliente_telefono text default '',
  direccion_zona text not null,
  modalidad text not null default 'Alquiler Mensual',
  equipos_resumen text not null,
  seriales text default '',
  fecha_instalacion date not null default current_date,
  garantia_hasta date,
  proximo_mantenimiento date,
  estado text not null default 'activa' check (estado in ('activa', 'mantenimiento_pendiente', 'pausada')),
  notas text default '',
  created_at timestamptz not null default now()
);

-- 4. Tabla de solicitudes de soporte técnico (creadas por clientes desde su portal)
create table if not exists public.solicitudes_soporte (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  cliente_nombre text default '',
  cliente_telefono text default '',
  asunto text not null,
  descripcion text not null,
  estado text not null default 'abierta' check (estado in ('abierta', 'en_proceso', 'resuelta')),
  created_at timestamptz not null default now()
);

-- =============================================================================
-- Row Level Security (RLS) — Seguridad real a nivel de filas
-- =============================================================================
alter table public.profiles enable row level security;
alter table public.cotizaciones enable row level security;
alter table public.instalaciones enable row level security;
alter table public.solicitudes_soporte enable row level security;

-- Políticas para PROFILES
drop policy if exists "Ver propio perfil o admin" on public.profiles;
create policy "Ver propio perfil o admin"
  on public.profiles for select
  using (auth.uid() = id or public.is_admin());

drop policy if exists "Actualizar propio perfil sin cambiar rol" on public.profiles;
create policy "Actualizar propio perfil sin cambiar rol"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id and role = (select p.role from public.profiles p where p.id = auth.uid()));

-- Políticas para COTIZACIONES
drop policy if exists "Cualquiera puede registrar cotizacion" on public.cotizaciones;
create policy "Cualquiera puede registrar cotizacion"
  on public.cotizaciones for insert
  with check (true);

drop policy if exists "Ver propias cotizaciones o admin" on public.cotizaciones;
create policy "Ver propias cotizaciones o admin"
  on public.cotizaciones for select
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Solo admin actualiza cotizaciones" on public.cotizaciones;
create policy "Solo admin actualiza cotizaciones"
  on public.cotizaciones for update
  using (public.is_admin());

drop policy if exists "Solo admin elimina cotizaciones" on public.cotizaciones;
create policy "Solo admin elimina cotizaciones"
  on public.cotizaciones for delete
  using (public.is_admin());

-- Políticas para INSTALACIONES
drop policy if exists "Cliente ve sus instalaciones o admin" on public.instalaciones;
create policy "Cliente ve sus instalaciones o admin"
  on public.instalaciones for select
  using (
    auth.uid() = client_user_id
    or lower(coalesce(client_email, '')) = lower(coalesce((select email from public.profiles where id = auth.uid()), ''))
    or public.is_admin()
  );

drop policy if exists "Solo admin gestiona instalaciones" on public.instalaciones;
create policy "Solo admin gestiona instalaciones"
  on public.instalaciones for all
  using (public.is_admin())
  with check (public.is_admin());

-- Políticas para SOLICITUDES DE SOPORTE
drop policy if exists "Cliente crea sus solicitudes" on public.solicitudes_soporte;
create policy "Cliente crea sus solicitudes"
  on public.solicitudes_soporte for insert
  with check (auth.uid() = user_id);

drop policy if exists "Cliente ve sus solicitudes o admin" on public.solicitudes_soporte;
create policy "Cliente ve sus solicitudes o admin"
  on public.solicitudes_soporte for select
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Solo admin actualiza solicitudes" on public.solicitudes_soporte;
create policy "Solo admin actualiza solicitudes"
  on public.solicitudes_soporte for update
  using (public.is_admin());

-- =============================================================================
-- Asegurar rol ADMIN para beikervillarroel37@gmail.com (seguro de ejecutar
-- antes o después de registrarte en acceso.html)
-- =============================================================================
update public.profiles
set role = 'admin'
where lower(email) = lower('beikervillarroel37@gmail.com');

-- =============================================================================
-- 5. Consulta pública sin contraseña de garantía y próximo mantenimiento
--    Acepta códigos como 'SIPV-001', 'SIPV-2026-001' o numérico '1'.
--    Devuelve ÚNICAMENTE campos no sensibles (sin teléfonos, correos ni dirección exacta).
-- =============================================================================
create or replace function public.consultar_garantia_por_codigo(p_codigo text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_norm text;
  v_match text[];
  v_id bigint;
  v_inst public.instalaciones%rowtype;
  v_codigo_fmt text;
  v_cliente_parts text[];
  v_cliente_etiqueta text;
  v_zona_parts text[];
  v_zona_publica text;
begin
  v_norm := upper(trim(coalesce(p_codigo, '')));
  if v_norm = '' or length(v_norm) > 40 then
    return null;
  end if;

  -- Normaliza espacios o guiones bajos a guión simple
  v_norm := regexp_replace(v_norm, '[\s_]+', '-', 'g');

  -- Acepta SIPV-001, SIPV-2026-001, #001 o 1
  v_match := regexp_match(v_norm, '^(?:SIPV-(?:20\d{2}-)?)?#?0*(\d{1,9})$');
  if v_match is null or v_match[1] is null then
    return null;
  end if;

  v_id := v_match[1]::bigint;
  if v_id <= 0 then
    return null;
  end if;

  select *
  into v_inst
  from public.instalaciones
  where id = v_id
  limit 1;

  if not found then
    return null;
  end if;

  -- Código formateado sin truncar IDs >= 1000
  v_codigo_fmt := 'SIPV-' || case
    when length(v_inst.id::text) < 3 then lpad(v_inst.id::text, 3, '0')
    else v_inst.id::text
  end;

  -- Etiqueta pública enmascarada (solo primer nombre + inicial o nombre de condominio/inmueble)
  v_cliente_parts := regexp_split_to_array(trim(coalesce(v_inst.cliente_nombre, '')), '\s+');
  if coalesce(array_length(v_cliente_parts, 1), 0) = 0 or v_cliente_parts[1] = '' then
    v_cliente_etiqueta := 'Cliente verificado';
  elsif v_cliente_parts[1] ~* '^(res\.?|residencias?|edif\.?|edificio|torre|condominio|c\.?c\.?|centro|local|oficina|galp[oó]n|comercial|inversiones|grupo|cl[ií]nica|colegio|farmacia)$' then
    v_cliente_etiqueta := trim(
      regexp_replace(
        array_to_string(v_cliente_parts[1:least(array_length(v_cliente_parts, 1), 3)], ' '),
        '\s*\([^)]*\)',
        '',
        'g'
      )
    );
  elsif array_length(v_cliente_parts, 1) = 1 then
    v_cliente_etiqueta := v_cliente_parts[1];
  else
    v_cliente_etiqueta := v_cliente_parts[1] || ' ' || upper(left(v_cliente_parts[2], 1)) || '.';
  end if;

  -- Zona general (si se guardó dirección con múltiples segmentos separados por coma, expone solo la zona/ciudad final)
  v_zona_parts := regexp_split_to_array(trim(coalesce(v_inst.direccion_zona, '')), '\s*,\s*');
  if coalesce(array_length(v_zona_parts, 1), 0) > 2 then
    v_zona_publica := v_zona_parts[array_length(v_zona_parts, 1) - 1] || ', ' || v_zona_parts[array_length(v_zona_parts, 1)];
  else
    v_zona_publica := coalesce(nullif(trim(v_inst.direccion_zona), ''), 'Caracas');
  end if;

  return jsonb_build_object(
    'codigo', v_codigo_fmt,
    'cliente_etiqueta', v_cliente_etiqueta,
    'modalidad', coalesce(v_inst.modalidad, ''),
    'zona', v_zona_publica,
    'equipos_resumen', coalesce(v_inst.equipos_resumen, ''),
    'fecha_instalacion', v_inst.fecha_instalacion,
    'garantia_hasta', v_inst.garantia_hasta,
    'proximo_mantenimiento', v_inst.proximo_mantenimiento,
    'estado', coalesce(v_inst.estado, 'activa')
  );
end;
$$;

revoke all on function public.consultar_garantia_por_codigo(text) from public;
grant execute on function public.consultar_garantia_por_codigo(text) to anon, authenticated;

-- =============================================================================
-- 6. Cierre Diario Automático (8:00 PM VET) e Historial de Cierres
--    Archiva las cotizaciones del día para reiniciar el panel a 0 cada noche
--    sin perder nunca el historial de clientes ni reportes anteriores.
-- =============================================================================
create table if not exists public.cierres_diarios (
  id bigint generated always as identity primary key,
  fecha_cierre date not null,
  hora_cierre text not null default '20:00 VET',
  tipo text not null default 'automatico' check (tipo in ('automatico', 'manual')),
  total_cotizaciones integer not null default 0,
  total_pendientes integer not null default 0,
  total_seguimiento integer not null default 0,
  total_aceptadas integer not null default 0,
  total_descartadas integer not null default 0,
  monto_min_total integer not null default 0,
  monto_max_total integer not null default 0,
  detalle jsonb not null default '[]'::jsonb,
  enviado_correo boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.cotizaciones
  add column if not exists archivada boolean not null default false;

alter table public.cotizaciones
  add column if not exists cierre_id bigint references public.cierres_diarios (id) on delete set null;

create index if not exists idx_cotizaciones_archivada_created
  on public.cotizaciones (archivada, created_at desc);

alter table public.cierres_diarios enable row level security;

drop policy if exists "Solo admin gestiona cierres diarios" on public.cierres_diarios;
create policy "Solo admin gestiona cierres diarios"
  on public.cierres_diarios for all
  using (public.is_admin())
  with check (public.is_admin());


