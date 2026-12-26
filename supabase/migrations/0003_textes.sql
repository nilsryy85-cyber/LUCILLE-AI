-- Textes juridiques partagés, découpés par article. Seul un administrateur les ajoute.
create table public.app_admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.app_admins enable row level security;
create policy "voir son propre rôle" on public.app_admins for select to authenticated
  using (user_id = (select auth.uid()));

create table public.legal_texts (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 200),
  source text check (length(source) <= 500),
  created_at timestamptz not null default now()
);

create table public.legal_articles (
  id bigint generated always as identity primary key,
  text_id uuid not null references public.legal_texts (id) on delete cascade,
  position integer not null,
  number text not null check (length(number) <= 40),
  content text not null check (length(content) <= 8000),
  search tsvector generated always as (to_tsvector('french'::regconfig, content)) stored
);
create index legal_articles_search on public.legal_articles using gin (search);
create index legal_articles_text on public.legal_articles (text_id);

alter table public.legal_texts enable row level security;
alter table public.legal_articles enable row level security;

create policy "lire les textes" on public.legal_texts for select to authenticated using (true);
create policy "ajouter un texte" on public.legal_texts for insert to authenticated
  with check (exists (select 1 from public.app_admins where user_id = (select auth.uid())));
create policy "supprimer un texte" on public.legal_texts for delete to authenticated
  using (exists (select 1 from public.app_admins where user_id = (select auth.uid())));
create policy "lire les articles" on public.legal_articles for select to authenticated using (true);
create policy "ajouter un article" on public.legal_articles for insert to authenticated
  with check (exists (select 1 from public.app_admins where user_id = (select auth.uid())));

-- Articles les plus proches d'une question (l'article demandé par son numéro passe en premier).
create function public.search_articles(question text, max_results integer default 4)
returns table (title text, number text, content text)
language sql stable security invoker set search_path = ''
as $$
  with q as (
    select
      nullif(replace(plainto_tsquery('french'::regconfig, regexp_replace(lower(question), '\marticles?\M', ' ', 'g'))::text, '&', '|'), '')::tsquery as words,
      replace((regexp_match(lower(question), 'art(?:icle|\.)\s*(premier|\d+)'))[1], 'premier', '1') as num
  )
  select t.title, a.number, a.content
  from public.legal_articles a
  join public.legal_texts t on t.id = a.text_id
  cross join q
  where a.search @@ q.words or a.number = q.num
  order by (a.number = q.num) desc nulls last,
    coalesce(ts_rank(a.search, q.words), 0)
      + coalesce(ts_rank(to_tsvector('french'::regconfig, t.title), q.words), 0) desc
  limit least(max_results, 8)
$$;
revoke execute on function public.search_articles(text, integer) from public, anon;
grant execute on function public.search_articles(text, integer) to authenticated;
