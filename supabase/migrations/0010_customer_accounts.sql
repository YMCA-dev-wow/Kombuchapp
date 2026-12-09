-- =====================================================================
-- Kombucha App - migration 0010 : comptes clients (espace « Mon compte »)
-- A executer APRES 0009.
--
-- Connexion SANS mot de passe : le client saisit son email et recoit un lien
-- a usage unique (valable 15 minutes) et un code a 6 chiffres equivalent. Les
-- liens et codes ne sont JAMAIS stockes en clair (empreinte HMAC seulement).
--
-- - customers : un compte = une adresse email (+ nom d'affichage).
-- - login_requests : demandes de connexion (limitees par adresse et par jour
--   pour proteger le quota d'emails ; nettoyees regulierement).
-- - regular_clients.customer_id : rattache un client regulier a un compte
--   (le client gere alors ses livraisons lui-meme) ; created_by dit qui l'a
--   cree (producteur ou client).
-- Aucune policy publique : tout passe par la cle service_role, cote serveur.
-- =====================================================================

create table if not exists customers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  name text,
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);

create table if not exists login_requests (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  token_hash text not null unique,
  code_hash text not null,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists login_requests_email_idx
  on login_requests (email, created_at desc);

alter table customers enable row level security;
alter table login_requests enable row level security;

alter table regular_clients
  add column if not exists customer_id uuid references customers(id) on delete cascade,
  add column if not exists created_by text not null default 'admin'
    check (created_by in ('admin', 'client'));

create index if not exists regular_clients_customer_idx
  on regular_clients (customer_id);
