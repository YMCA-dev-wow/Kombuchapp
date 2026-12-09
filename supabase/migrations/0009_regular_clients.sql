-- =====================================================================
-- Kombucha App - migration 0009 : clients reguliers (commandes recurrentes)
-- A executer APRES 0008.
--
-- Un client regulier prend chaque semaine une quantite fixe, le meme jour,
-- sans passer commande. L'appli cree automatiquement ses commandes pour les
-- 2 prochaines semaines (style "commande manuelle" : created_by = admin, le
-- stock de la boutique n'est JAMAIS touche), avec le goût "a renseigner".
--
-- - regular_clients : la liste des reguliers (jour de livraison ISO 1 = lundi
--   ... 7 = dimanche, quantite, vendu/offert, montant total de la ligne,
--   pause, semaines sautees).
-- - orders.recurring_id / recurring_date : rattache une commande a son regulier
--   et a la date de livraison d'origine. L'index UNIQUE empeche de creer deux
--   fois la meme livraison (NULL distincts : les commandes normales ne sont
--   pas concernees).
-- Aucune policy publique sur regular_clients : accessible uniquement avec la
-- cle service_role, cote serveur.
-- =====================================================================

create table if not exists regular_clients (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null,
  quantity integer not null check (quantity > 0),
  weekday smallint not null check (weekday between 1 and 7),
  order_type text not null default 'vendu' check (order_type in ('vendu', 'donne')),
  unit_amount numeric,
  active boolean not null default true,
  skipped_dates date[] not null default '{}',
  created_at timestamptz not null default now()
);

alter table regular_clients enable row level security;

alter table orders
  add column if not exists recurring_id uuid references regular_clients(id) on delete set null,
  add column if not exists recurring_date date;

create unique index if not exists orders_recurring_unique
  on orders (recurring_id, recurring_date);
