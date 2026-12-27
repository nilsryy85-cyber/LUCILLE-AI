-- Partage par code (une copie) et séances de révision à plusieurs.
create table public.shares (
  code text primary key default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('note', 'cards', 'quiz', 'plan')),
  title text not null check (length(title) between 1 and 200),
  payload jsonb not null check (pg_column_size(payload) <= 100000),
  created_at timestamptz not null default now()
);
alter table public.shares enable row level security;
create policy "mes partages" on public.shares for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

-- Qui connaît le code peut lire ce partage, et lui seul.
create function public.get_share(share_code text)
returns table (kind text, title text, payload jsonb)
language sql stable security definer set search_path = ''
as $$ select s.kind, s.title, s.payload from public.shares s where s.code = upper(trim(share_code)) and auth.uid() is not null $$;

create table public.saved_quizzes (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  topic text not null check (length(topic) between 1 and 200),
  questions jsonb not null check (pg_column_size(questions) <= 20000),
  created_at timestamptz not null default now()
);
alter table public.saved_quizzes enable row level security;
create policy "ses lignes" on public.saved_quizzes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  host uuid not null references auth.users (id) on delete cascade,
  title text not null check (length(title) between 1 and 100),
  minutes integer not null check (minutes in (30, 60, 90)),
  capacity integer not null check (capacity between 2 and 8),
  started_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.room_members (
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(name) between 1 and 30),
  subject text not null default '' check (length(subject) <= 150),
  chapters text not null default '' check (length(chapters) <= 300),
  removed boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);
create table public.room_posts (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  author text not null check (length(author) between 1 and 30),
  topic text not null default '' check (length(topic) <= 150),
  chapter text not null default '' check (length(chapter) <= 100),
  kind text not null default 'message' check (kind in ('message', 'partage', 'lucille')),
  body text not null check (length(body) between 1 and 6000),
  share_code text,
  created_at timestamptz not null default now()
);
create index room_posts_room on public.room_posts (room_id, id);
create index room_members_user on public.room_members (user_id);

-- security definer : évite que les règles se consultent elles-mêmes en boucle.
create function public.is_member(room uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.room_members m where m.room_id = room and m.user_id = auth.uid() and not m.removed) $$;

create function public.is_open(room uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.rooms r where r.id = room and (r.started_at is null or now() < r.started_at + make_interval(mins => r.minutes))) $$;

alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.room_posts enable row level security;

create policy "voir ses séances" on public.rooms for select to authenticated using (public.is_member(id));
create policy "l'hôte démarre" on public.rooms for update to authenticated
  using (host = (select auth.uid())) with check (host = (select auth.uid()));
create policy "l'hôte supprime" on public.rooms for delete to authenticated using (host = (select auth.uid()));
create policy "voir les participants" on public.room_members for select to authenticated using (public.is_member(room_id));
create policy "lire la séance" on public.room_posts for select to authenticated using (public.is_member(room_id));
create policy "contribuer" on public.room_posts for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_member(room_id) and public.is_open(room_id));
create policy "retirer un message" on public.room_posts for delete to authenticated
  using (user_id = (select auth.uid()) or exists (select 1 from public.rooms r where r.id = room_id and r.host = (select auth.uid())));

create function public.create_room(title text, minutes integer, capacity integer, name text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare new_id uuid;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  insert into public.rooms (host, title, minutes, capacity) values (auth.uid(), title, minutes, capacity) returning id into new_id;
  insert into public.room_members (room_id, user_id, name) values (new_id, auth.uid(), name);
  return new_id;
end $$;

create function public.join_room(room_code text, name text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare r public.rooms; m public.room_members;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  select * into r from public.rooms where code = upper(trim(room_code)) for update;
  if not found then raise exception 'Code inconnu'; end if;
  select * into m from public.room_members where room_id = r.id and user_id = auth.uid();
  if found then
    if m.removed then raise exception 'Tu as été retiré de cette séance'; end if;
    return r.id;
  end if;
  if r.started_at is not null then raise exception 'La séance a déjà commencé'; end if;
  if (select count(*) from public.room_members where room_id = r.id and not removed) >= r.capacity then
    raise exception 'La séance est complète';
  end if;
  insert into public.room_members (room_id, user_id, name) values (r.id, auth.uid(), name);
  return r.id;
end $$;

create function public.set_subject(room uuid, subject text, chapters text)
returns void language sql security definer set search_path = ''
as $$ update public.room_members m set subject = set_subject.subject, chapters = set_subject.chapters
  where m.room_id = room and m.user_id = auth.uid() and not m.removed $$;

create function public.remove_member(room uuid, member uuid)
returns void language sql security definer set search_path = ''
as $$ update public.room_members m set removed = true
  where m.room_id = room and m.user_id = member and member <> auth.uid()
    and exists (select 1 from public.rooms r where r.id = room and r.host = auth.uid()) $$;

revoke execute on function public.get_share(text), public.is_member(uuid), public.is_open(uuid), public.create_room(text, integer, integer, text),
  public.join_room(text, text), public.set_subject(uuid, text, text), public.remove_member(uuid, uuid) from public, anon;
grant execute on function public.get_share(text), public.is_member(uuid), public.is_open(uuid), public.create_room(text, integer, integer, text),
  public.join_room(text, text), public.set_subject(uuid, text, text), public.remove_member(uuid, uuid) to authenticated;
