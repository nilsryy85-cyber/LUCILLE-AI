-- Les comptes sont gérés par Supabase Auth (auth.users).
create table public.learner_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  level text not null default '',
  country text not null default '',
  subjects text not null default '',
  goals text not null default '',
  updated_at timestamptz not null default now()
);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null default 'Nouvelle conversation',
  created_at timestamptz not null default now()
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz not null default now()
);

create index on public.conversations (user_id);
create index on public.messages (conversation_id);

alter table public.learner_profiles enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;

create policy "profil du proprietaire" on public.learner_profiles
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "conversations du proprietaire" on public.conversations
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "messages du proprietaire" on public.messages
  for all to authenticated
  using (exists (select 1 from public.conversations c
                 where c.id = conversation_id and c.user_id = auth.uid()))
  with check (exists (select 1 from public.conversations c
                      where c.id = conversation_id and c.user_id = auth.uid()));
