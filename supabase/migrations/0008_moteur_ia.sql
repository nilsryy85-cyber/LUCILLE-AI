-- Moteur multi-fournisseurs : réglages, clés chiffrées, consommation, pannes et cache.
create schema if not exists private;
-- Empreinte du secret du serveur IA : lui seul peut lire les clés chiffrées et écrire la consommation.
create table private.worker_secret (hash text primary key);

create function private.check_secret(p text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.worker_secret where hash = encode(sha256(convert_to(p, 'utf8')), 'hex')) then
    raise exception 'accès refusé';
  end if;
end $$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.app_admins where user_id = auth.uid())
$$;

create table public.ai_providers (
  name text primary key check (name in ('workersai', 'gemini', 'groq', 'openai', 'anthropic')),
  enabled boolean not null default true,
  priority smallint not null,
  paid boolean not null default false,
  -- Plafond mensuel en dollars. Un fournisseur payant à 0 n'est jamais appelé.
  monthly_budget numeric(10, 2) not null default 0 check (monthly_budget >= 0),
  key_cipher text,
  has_key boolean generated always as (key_cipher is not null) stored
);
insert into public.ai_providers (name, priority, paid) values
  ('gemini', 1, false), ('workersai', 2, false), ('groq', 3, false), ('openai', 4, true), ('anthropic', 5, true);

create table public.ai_models (
  id bigint generated always as identity primary key,
  provider text not null references public.ai_providers (name),
  model text not null check (length(model) between 1 and 100),
  tier text not null check (tier in ('eco', 'fort')),
  price_in numeric(10, 4) not null default 0 check (price_in >= 0),  -- dollars par million de tokens
  price_out numeric(10, 4) not null default 0 check (price_out >= 0),
  enabled boolean not null default true,
  unique (provider, model, tier)
);
insert into public.ai_models (provider, model, tier, price_in, price_out) values
  ('gemini', 'gemini-3.5-flash-lite', 'eco', 0, 0),
  ('gemini', 'gemini-3.8-flash', 'fort', 0, 0),
  ('workersai', '@cf/openai/gpt-oss-120b', 'eco', 0, 0),
  ('workersai', '@cf/openai/gpt-oss-120b', 'fort', 0, 0),
  ('groq', 'openai/gpt-oss-20b', 'eco', 0, 0),
  ('groq', 'openai/gpt-oss-120b', 'fort', 0, 0),
  ('openai', 'gpt-6-luna', 'eco', 0.10, 0.50),
  ('openai', 'gpt-6.2-sol', 'fort', 2, 10),
  ('anthropic', 'claude-haiku-5-5', 'eco', 0.10, 0.50),
  ('anthropic', 'claude-sonnet-5-5', 'fort', 2, 10);

create table public.ai_settings (id boolean primary key default true check (id), value jsonb not null);
insert into public.ai_settings (value) values ('{
  "daily_limit": 5, "per_minute": 6, "alert_percent": 80, "cache": true,
  "switch_on": ["rate", "down", "auth", "timeout"],
  "routes": {"simple": "eco", "cours": "eco", "fiche": "eco", "quiz": "eco", "devoir": "fort", "jurisprudence": "fort"}
}');

create table public.ai_state (
  provider text primary key references public.ai_providers (name),
  failures integer not null default 0,
  open_until timestamptz,
  last_error text,
  limits jsonb
);
create table public.ai_calls (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid references auth.users (id) on delete set null,
  provider text not null,
  model text not null,
  task text not null,
  tokens_in integer not null default 0,
  tokens_out integer not null default 0,
  cost numeric(12, 6) not null default 0
);
create index on public.ai_calls (at);
create table public.ai_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  from_provider text not null,
  to_provider text,
  reason text not null
);
create table public.ai_cache (hash text primary key, answer text not null, at timestamptz not null default now());
create table public.ai_hits (user_id uuid not null references auth.users (id) on delete cascade, at timestamptz not null default now());
create index on public.ai_hits (user_id, at);

-- Administration : seul un administrateur lit et règle.
do $$
declare t text;
begin
  foreach t in array array['ai_providers', 'ai_models', 'ai_settings', 'ai_state', 'ai_calls', 'ai_events', 'ai_cache', 'ai_hits'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
  foreach t in array array['ai_providers', 'ai_models', 'ai_settings', 'ai_state', 'ai_calls', 'ai_events'] loop
    execute format('create policy "admin lit" on public.%I for select to authenticated using (public.is_admin())', t);
  end loop;
  foreach t in array array['ai_providers', 'ai_models', 'ai_settings'] loop
    execute format('create policy "admin modifie" on public.%I for update to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;
create policy "admin ajoute un modèle" on public.ai_models for insert to authenticated with check (public.is_admin());
create policy "admin remet en service" on public.ai_state for delete to authenticated using (public.is_admin());

-- Tout ce dont le serveur a besoin pour choisir un fournisseur.
create function public.ai_context(p_secret text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare recent integer;
begin
  perform private.check_secret(p_secret);
  delete from public.ai_hits where at < now() - interval '1 minute';
  insert into public.ai_hits (user_id) values (auth.uid());
  select count(*) into recent from public.ai_hits where user_id = auth.uid();
  return jsonb_build_object(
    'recent', recent,
    'settings', (select value from public.ai_settings),
    'providers', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from public.ai_providers p),
    'models', (select coalesce(jsonb_agg(to_jsonb(m)), '[]') from public.ai_models m where m.enabled),
    'state', (select coalesce(jsonb_agg(to_jsonb(s)), '[]') from public.ai_state s),
    'spent', (select coalesce(jsonb_object_agg(provider, total), '{}') from
      (select provider, sum(cost) as total from public.ai_calls where at >= date_trunc('month', now()) group by provider) x)
  );
end $$;

-- Enregistre ce qui s'est passé : appels, pannes, changements de fournisseur.
create function public.ai_record(p_secret text, p_calls jsonb, p_states jsonb, p_events jsonb, p_refund boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_secret(p_secret);
  insert into public.ai_calls (user_id, provider, model, task, tokens_in, tokens_out, cost)
    select auth.uid(), c.provider, c.model, c.task, c.tokens_in, c.tokens_out, c.cost
    from jsonb_to_recordset(p_calls) as c(provider text, model text, task text, tokens_in integer, tokens_out integer, cost numeric);
  insert into public.ai_state as s (provider, failures, open_until, last_error, limits)
    select n.provider, n.failures, n.open_until, n.last_error, n.limits
    from jsonb_to_recordset(p_states) as n(provider text, failures integer, open_until timestamptz, last_error text, limits jsonb)
    on conflict (provider) do update set failures = excluded.failures, open_until = excluded.open_until,
      last_error = excluded.last_error, limits = coalesce(excluded.limits, s.limits);
  insert into public.ai_events (from_provider, to_provider, reason)
    select e.from_provider, e.to_provider, e.reason
    from jsonb_to_recordset(p_events) as e(from_provider text, to_provider text, reason text);
  -- Aucune réponse obtenue : le crédit est rendu.
  if p_refund then
    update public.ai_usage set count = greatest(count - 1, 0) where user_id = auth.uid() and day = (now() at time zone 'utc')::date;
  end if;
end $$;

create function public.ai_cache_io(p_secret text, p_hash text, p_answer text default null) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_secret(p_secret);
  if p_answer is not null then
    insert into public.ai_cache (hash, answer) values (p_hash, p_answer)
      on conflict (hash) do update set answer = excluded.answer, at = now();
    delete from public.ai_cache where at < now() - interval '7 days';
    return null;
  end if;
  return (select answer from public.ai_cache where hash = p_hash and at > now() - interval '7 days');
end $$;

-- Bilan du mois pour l'administrateur.
create function public.ai_report() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when public.is_admin() then (
    select jsonb_agg(to_jsonb(r)) from (
      select c.provider, c.model, c.task, coalesce(u.email, 'compte supprimé') as who,
        count(*) as calls, sum(c.tokens_in + c.tokens_out) as tokens, sum(c.cost) as cost
      from public.ai_calls c left join auth.users u on u.id = c.user_id
      where c.at >= date_trunc('month', now())
      group by 1, 2, 3, 4) r)
  end
$$;

revoke execute on function public.is_admin(), public.ai_context(text), public.ai_record(text, jsonb, jsonb, jsonb, boolean),
  public.ai_cache_io(text, text, text), public.ai_report() from public, anon;
grant execute on function public.is_admin(), public.ai_context(text), public.ai_record(text, jsonb, jsonb, jsonb, boolean),
  public.ai_cache_io(text, text, text), public.ai_report() to authenticated;
revoke all on schema private from public, anon, authenticated;
