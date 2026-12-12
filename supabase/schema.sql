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
