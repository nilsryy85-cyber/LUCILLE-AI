-- Apprentissages, programme, flashcards et notes : chacun ne voit que ses lignes.
create table public.chapters (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject text not null check (length(subject) between 1 and 100),
  title text not null check (length(title) between 1 and 200),
  mastery smallint not null default 0 check (mastery between 0 and 3),
  created_at timestamptz not null default now()
);
create table public.sessions (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null default 'seance' check (kind in ('seance', 'echeance')),
  subject text not null check (length(subject) between 1 and 200),
  activity text not null default '' check (length(activity) <= 300),
  day date not null,
  minutes integer not null default 0 check (minutes between 0 and 600),
  done boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.flashcards (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject text not null default '' check (length(subject) <= 100),
  front text not null check (length(front) between 1 and 500),
  back text not null check (length(back) between 1 and 2000),
  box smallint not null default 0 check (box between 0 and 5),
  due date not null default current_date,
  created_at timestamptz not null default now()
);
create table public.notes (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (length(title) between 1 and 200),
  body text not null default '' check (length(body) <= 20000),
  created_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['chapters', 'sessions', 'flashcards', 'notes'] loop
    execute format('create index %I on public.%I (user_id)', t || '_user', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "ses lignes" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

alter table public.learner_profiles
  add column difficulties text not null default '',
  add column habits text not null default '';
