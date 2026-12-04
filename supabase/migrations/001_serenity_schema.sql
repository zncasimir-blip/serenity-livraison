-- Serenity Livraison — socle de base de données Supabase
-- À exécuter dans un projet Supabase dédié après revue avant mise en production.
-- Les secrets de service_role restent exclusivement côté serveur.

create extension if not exists pgcrypto;

create type public.app_role as enum ('client','courier','restaurant','merchant','admin');
create type public.approval_status as enum ('pending','approved','rejected','suspended');
create type public.delivery_kind as enum ('meal','parcel');
create type public.delivery_status as enum ('new','accepted','preparing','ready','assigned','picked','delivering','delivered','cancelled');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text,
  phone text,
  role public.app_role not null default 'client',
  approval public.approval_status not null default 'approved',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index one_serenity_admin_only on public.profiles ((role)) where role='admin';

create table public.partners (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.profiles(id),
  role public.app_role not null check (role in ('restaurant','merchant')),
  name text not null,
  description text,
  phone text,
  address text,
  latitude double precision,
  longitude double precision,
  approval public.approval_status not null default 'pending',
  created_at timestamptz not null default now()
);

create table public.partner_applications (
  id uuid primary key default gen_random_uuid(),
  applicant_id uuid not null references public.profiles(id),
  requested_role public.app_role not null check (requested_role in ('courier','restaurant','merchant')),
  application_data jsonb not null default '{}'::jsonb,
  status public.approval_status not null default 'pending',
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.partner_payment_accounts (
  partner_id uuid primary key references public.partners(id) on delete cascade,
  payment_method text not null,
  payment_account_ref text not null,
  account_display_name text,
  updated_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partners(id) on delete cascade,
  name text not null,
  description text,
  category text,
  price numeric(12,2) not null check (price >= 0),
  image_path text,
  available boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.delivery_orders (
  id uuid primary key default gen_random_uuid(),
  public_reference text not null unique,
  kind public.delivery_kind not null,
  customer_id uuid not null references public.profiles(id),
  partner_id uuid references public.partners(id),
  courier_id uuid references public.profiles(id),
  status public.delivery_status not null default 'new',
  parcel_description text,
  parcel_photo_path text,
  product_subtotal numeric(12,2) not null default 0 check (product_subtotal >= 0),
  delivery_fee numeric(12,2),
  delivery_fee_mode text,
  product_payment_method text,
  product_payment_reference text,
  product_payment_status text not null default 'not_verified',
  delivery_fee_payment_status text not null default 'due_on_delivery',
  assignment_mode text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Informations privées de destination : ne sont jamais exposées au partenaire restaurant/commerçant.
create table public.delivery_private_instructions (
  order_id uuid primary key references public.delivery_orders(id) on delete cascade,
  destination_lat double precision,
  destination_lng double precision,
  recipient_name text,
  recipient_phone text,
  pickup_address text,
  destination_address text not null,
  voice_storage_path text,
  created_at timestamptz not null default now()
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.delivery_orders(id) on delete cascade,
  product_id uuid references public.products(id),
  product_name text not null,
  unit_price numeric(12,2) not null check (unit_price >= 0),
  quantity integer not null check (quantity > 0)
);

create table public.order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.delivery_orders(id) on delete cascade,
  actor_id uuid references public.profiles(id),
  event_type text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.qr_confirmations (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.delivery_orders(id) on delete cascade,
  stage text not null check (stage in ('pickup','handover')),
  token_hash text not null,
  used_at timestamptz,
  used_by uuid references public.profiles(id),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique(order_id,stage)
);

create table public.courier_positions (
  courier_id uuid primary key references public.profiles(id) on delete cascade,
  order_id uuid not null references public.delivery_orders(id) on delete cascade,
  latitude double precision not null,
  longitude double precision not null,
  accuracy_m double precision,
  recorded_at timestamptz not null default now()
);

create table public.delivery_pricing (
  id boolean primary key default true check (id),
  mode text not null check (mode in ('fixed','distance')),
  fixed_fee numeric(12,2) not null default 0,
  base_fee numeric(12,2) not null default 0,
  per_km numeric(12,2) not null default 0,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);

create table public.delivery_zones (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  city text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.app_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.profiles(id),
  action text not null,
  target_table text,
  target_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Profil créé par le serveur à l'inscription : le rôle public par défaut est client.
-- Une demande partenaire/livreur devra être soumise à un endpoint serveur et approuvée par admin.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id,email,display_name,role,approval)
  values(new.id, new.email, nullif(new.raw_user_meta_data->>'display_name',''), 'client', 'approved');
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.profiles where id=auth.uid() and role='admin' and approval='approved');
$$;

alter table public.profiles enable row level security;
alter table public.partners enable row level security;
alter table public.partner_applications enable row level security;
alter table public.partner_payment_accounts enable row level security;
alter table public.products enable row level security;
alter table public.delivery_orders enable row level security;
alter table public.delivery_private_instructions enable row level security;
alter table public.order_items enable row level security;
alter table public.order_events enable row level security;
alter table public.qr_confirmations enable row level security;
alter table public.courier_positions enable row level security;
alter table public.delivery_pricing enable row level security;
alter table public.delivery_zones enable row level security;
alter table public.app_notifications enable row level security;
alter table public.admin_audit_log enable row level security;

-- Profils : un utilisateur lit son profil; l'admin peut lire tous les profils.
create policy "profile self read" on public.profiles for select to authenticated using (id=auth.uid() or public.is_admin());

-- Partenaires et catalogue public : seules les fiches approuvées et les produits disponibles sont publics.
create policy "applications own or admin read" on public.partner_applications for select to authenticated using (applicant_id=auth.uid() or public.is_admin());
create policy "approved partner payment handles public read" on public.partner_payment_accounts for select to anon,authenticated using (exists(select 1 from public.partners p where p.id=partner_id and p.approval='approved'));
create policy "approved partners public read" on public.partners for select to anon,authenticated using (approval='approved' or owner_id=auth.uid() or public.is_admin());
create policy "approved products public read" on public.products for select to anon,authenticated using ((available=true and exists(select 1 from public.partners p where p.id=partner_id and p.approval='approved')) or public.is_admin() or exists(select 1 from public.partners p where p.id=partner_id and p.owner_id=auth.uid()));
create policy "partner manage products" on public.products for all to authenticated using (public.is_admin() or exists(select 1 from public.partners p where p.id=partner_id and p.owner_id=auth.uid() and p.approval='approved')) with check (public.is_admin() or exists(select 1 from public.partners p where p.id=partner_id and p.owner_id=auth.uid() and p.approval='approved'));

-- Commandes : le client, le partenaire concerné, le livreur affecté et l'admin peuvent lire.
-- Aucune insertion ou transition directe depuis le navigateur : passer par une fonction serveur.
create policy "order participants read" on public.delivery_orders for select to authenticated using (customer_id=auth.uid() or courier_id=auth.uid() or public.is_admin() or exists(select 1 from public.partners p where p.id=partner_id and p.owner_id=auth.uid()));
create policy "private instructions client courier admin read" on public.delivery_private_instructions for select to authenticated using (exists(select 1 from public.delivery_orders o where o.id=order_id and (o.customer_id=auth.uid() or o.courier_id=auth.uid() or public.is_admin())));
create policy "order items participants read" on public.order_items for select to authenticated using (exists(select 1 from public.delivery_orders o where o.id=order_id and (o.customer_id=auth.uid() or o.courier_id=auth.uid() or public.is_admin() or exists(select 1 from public.partners p where p.id=o.partner_id and p.owner_id=auth.uid()))));
create policy "order events participants read" on public.order_events for select to authenticated using (exists(select 1 from public.delivery_orders o where o.id=order_id and (o.customer_id=auth.uid() or o.courier_id=auth.uid() or public.is_admin() or exists(select 1 from public.partners p where p.id=o.partner_id and p.owner_id=auth.uid()))));

-- Positions et QR : aucune politique client directe d'écriture/validation.
-- Les Edge Functions vérifient mission active, acteur, étape, token à usage unique et droits avant écriture.
create policy "mission participants read positions" on public.courier_positions for select to authenticated using (courier_id=auth.uid() or public.is_admin() or exists(select 1 from public.delivery_orders o where o.id=order_id and o.customer_id=auth.uid()));
create policy "notifications own read" on public.app_notifications for select to authenticated using (user_id=auth.uid() or public.is_admin());
create policy "notifications own update" on public.app_notifications for update to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());
create policy "pricing authenticated read" on public.delivery_pricing for select to authenticated using (true);
create policy "zones public read" on public.delivery_zones for select to anon,authenticated using (is_active=true or public.is_admin());
create policy "admin audit only" on public.admin_audit_log for select to authenticated using (public.is_admin());

-- IMPORTANT : les insertions/modifications sensibles (rôles, affectation, statuts, QR,
-- positions GPS, tarification, paiement, approbations et audit) doivent passer par des Edge Functions
-- vérifiées côté serveur. Ne pas ajouter de policy permissive au client pour ces opérations.

create table public.courier_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  vehicle_type text,
  vehicle_registration text,
  is_available boolean not null default false,
  approved_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.payment_records (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.delivery_orders(id) on delete cascade,
  payment_type text not null check (payment_type in ('product_direct','delivery_fee_cash')),
  payer_id uuid references public.profiles(id),
  payee_id uuid references public.profiles(id),
  amount numeric(12,2) not null check (amount >= 0),
  provider text,
  provider_reference text,
  status text not null default 'pending',
  verified_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  subscription jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.courier_profiles enable row level security;
alter table public.payment_records enable row level security;
alter table public.push_subscriptions enable row level security;

create policy "courier own or admin read" on public.courier_profiles for select to authenticated using (user_id=auth.uid() or public.is_admin());
create policy "payment participants read" on public.payment_records for select to authenticated using (payer_id=auth.uid() or payee_id=auth.uid() or public.is_admin() or exists(select 1 from public.delivery_orders o where o.id=order_id and (o.customer_id=auth.uid() or o.courier_id=auth.uid())));
create policy "push subscription own read" on public.push_subscriptions for select to authenticated using (user_id=auth.uid() or public.is_admin());

-- Les politiques d'écriture de ces tables sont volontairement absentes : seules les fonctions serveur
-- authentifiées peuvent créer/modifier les paiements, abonnements push et profils opérationnels.
