-- =====================================================================
-- Kombucha App - migration 0011 : pauses multiples, goût choisi par le client,
-- « recette du moment »
-- A executer APRES 0010.
--
-- 1) regular_pauses : plusieurs pauses par client regulier, chacune avec une
--    date de debut et une date de fin FACULTATIVE (NULL = sans fin). Elles
--    remplacent le simple interrupteur regular_clients.active : les
--    reguliers deja « en pause » (active = false) deviennent une pause sans
--    fin commencant aujourd'hui, puis active repasse a true.
-- 2) orders.flavor_set_by : qui a choisi le gout d'une livraison reguliere
--    ('client' ou 'admin' ; NULL = pas encore choisi).
-- 3) recipes.is_featured : « recette du moment » (recettes que le producteur
--    prefere voir commander : stock, saisonnalite). Mise en avant dans les
--    listes de choix de gout.
-- =====================================================================

alter table recipes
  add column if not exists is_featured boolean not null default false;

alter table orders
  add column if not exists flavor_set_by text
    check (flavor_set_by in ('client', 'admin'));

create table if not exists regular_pauses (
  id uuid primary key default gen_random_uuid(),
  regular_id uuid not null references regular_clients(id) on delete cascade,
  start_date date not null,
  end_date date check (end_date is null or end_date >= start_date),
  created_by text not null default 'admin' check (created_by in ('admin', 'client')),
  created_at timestamptz not null default now()
);

create index if not exists regular_pauses_regular_idx
  on regular_pauses (regular_id);

-- Aucune policy publique : acces uniquement avec la cle service_role, cote serveur.
alter table regular_pauses enable row level security;

-- Reprise de l'ancien interrupteur « en pause » (idempotent).
insert into regular_pauses (regular_id, start_date, end_date, created_by)
  select id, current_date, null, 'admin'
  from regular_clients
  where active = false
    and not exists (select 1 from regular_pauses p where p.regular_id = regular_clients.id);

update regular_clients set active = true where active = false;
