-- Résultats des quiz, visibles seulement par leur auteur.
create table public.quiz_results (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  topic text not null check (length(topic) between 1 and 200),
  score integer not null,
  total integer not null check (total > 0),
  created_at timestamptz not null default now(),
  check (score between 0 and total)
);
create index quiz_results_user on public.quiz_results (user_id, created_at desc);
alter table public.quiz_results enable row level security;
create policy "lire ses résultats" on public.quiz_results for select to authenticated using (user_id = (select auth.uid()));
create policy "ajouter son résultat" on public.quiz_results for insert to authenticated with check (user_id = (select auth.uid()));
