-- Compteur de questions par utilisateur et par jour (UTC).
create table public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  count integer not null default 0,
  primary key (user_id, day)
);

-- Aucune politique : la table n'est accessible que par la fonction ci-dessous.
alter table public.ai_usage enable row level security;

-- Compte une question et renvoie false si la limite du jour est dépassée.
create function public.consume_question(daily_limit integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  used integer;
begin
  insert into public.ai_usage as u (user_id, day, count)
  values (auth.uid(), (now() at time zone 'utc')::date, 1)
  on conflict (user_id, day) do update set count = u.count + 1
  returning u.count into used;
  return used <= daily_limit;
end;
$$;

revoke execute on function public.consume_question(integer) from public, anon;
grant execute on function public.consume_question(integer) to authenticated;
