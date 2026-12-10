-- PALM & TOEY – Find the Real Bride & Groom
-- Additive migration: creates only the game's own objects.
-- Trust model
--   guests  -> Edge Function -> game_*  functions (service_role only)
--   admins  -> Edge Function -> admin_* functions (their own JWT, checked against admin_users)
--   no table here is readable with the public API key.

create schema if not exists private;
create extension if not exists pgcrypto with schema extensions;

-- ───────────────────────── tables ─────────────────────────
create table public.game_settings (
  id                int primary key default 1 check (id = 1),
  status            text not null default 'draft' check (status in ('draft','drawn','locked','open','closed')),
  capacity          int  not null default 200 check (capacity between 20 and 200),
  scratch_threshold int  not null default 55  check (scratch_threshold between 30 and 90),
  wedding_url       text not null default ''  check (wedding_url = '' or wedding_url ~ '^https://[^\s<>"'']{1,300}$'),
  drawn_at timestamptz, locked_at timestamptz, opened_at timestamptz, closed_at timestamptz,
  reset_token_hash text, reset_requested_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.game_settings (id) values (1);

create table public.admin_users (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.images (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'normal' check (kind in ('bride','groom','normal')),
  storage_path text not null unique,
  bytes int, width int, height int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index images_one_bride on public.images (kind) where kind = 'bride';
create unique index images_one_groom on public.images (kind) where kind = 'groom';

create table public.players (
  id uuid primary key default gen_random_uuid(),
  player_code text not null unique,
  first_name  text not null check (char_length(first_name) between 1 and 40),
  last_name   text not null default '' check (char_length(last_name) <= 40),
  name_key    text not null unique,
  token_hash  text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  device_hash text,
  registered_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz
);

create table public.draw_results (
  slot int primary key check (slot between 1 and 200),
  result_type text not null check (result_type in ('bride','groom','normal')),
  image_id  uuid not null references public.images(id) on delete restrict,
  player_id uuid unique references public.players(id) on delete restrict,
  claimed_at timestamptz
);
create index draw_results_image on public.draw_results (image_id);
-- The database itself refuses a second bride or groom winner.
create unique index draw_one_bride on public.draw_results (result_type) where result_type = 'bride';
create unique index draw_one_groom on public.draw_results (result_type) where result_type = 'groom';

create table public.game_logs (
  id bigint generated always as identity primary key,
  actor uuid, actor_email text,
  action text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table private.game_rate (
  key text primary key,
  window_start timestamptz not null default now(),
  hits int not null default 1
);

-- ───────────────────────── RLS ─────────────────────────
create function private.is_game_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid())
$$;
revoke all on function private.is_game_admin() from public;
grant execute on function private.is_game_admin() to authenticated, service_role;

alter table public.game_settings enable row level security;
alter table public.admin_users   enable row level security;
alter table public.images        enable row level security;
alter table public.players       enable row level security;
alter table public.draw_results  enable row level security;
alter table public.game_logs     enable row level security;
alter table private.game_rate    enable row level security;

revoke all on public.game_settings, public.admin_users, public.images, public.players,
              public.draw_results, public.game_logs from anon, authenticated;
revoke all on private.game_rate from public, anon, authenticated;
grant select on public.game_settings, public.admin_users, public.images, public.players, public.game_logs to authenticated;

create policy "game admin reads settings" on public.game_settings for select to authenticated using ((select private.is_game_admin()));
create policy "game admin reads images"   on public.images        for select to authenticated using ((select private.is_game_admin()));
create policy "game admin reads players"  on public.players       for select to authenticated using ((select private.is_game_admin()));
create policy "game admin reads logs"     on public.game_logs     for select to authenticated using ((select private.is_game_admin()));
create policy "game admin sees self"      on public.admin_users   for select to authenticated using (user_id = (select auth.uid()));
-- draw_results: intentionally NO policy. Not even an admin may look up the winning slots.

-- ───────────────────────── guards ─────────────────────────
create function private.guard_draw() returns trigger
language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('game.draw_write', true), '') = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'UPDATE' and old.player_id is null and new.player_id is not null
     and new.slot = old.slot and new.result_type = old.result_type and new.image_id = old.image_id then
    return new;   -- the only change allowed: one guest claims one free slot, once
  end if;
  raise exception 'DRAW_IS_LOCKED';
end $$;
create trigger guard_draw before insert or update or delete on public.draw_results
  for each row execute function private.guard_draw();

create function private.guard_logs() returns trigger
language plpgsql set search_path = '' as $$
begin raise exception 'LOG_IS_APPEND_ONLY'; end $$;
create trigger guard_logs before update or delete on public.game_logs
  for each row execute function private.guard_logs();

-- ───────────────────────── helpers ─────────────────────────
create function private.rate_ok(p_key text, p_limit int, p_seconds int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into private.game_rate as r (key) values (p_key)
  on conflict (key) do update set
    hits = case when r.window_start < now() - make_interval(secs => p_seconds) then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_seconds) then now() else r.window_start end
  returning hits into n;
  return n <= p_limit;
end $$;

create function private.name_clean(p text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(normalize(coalesce(p,''), NFC), '[[:cntrl:][:space:]<>]+', ' ', 'g'))
$$;

create function private.glog(p_action text, p_details jsonb default '{}') returns void
language sql security definer set search_path = '' as $$
  insert into public.game_logs (actor, actor_email, action, details)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), p_action, coalesce(p_details, '{}'))
$$;

create function private.player_state(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'code', p.player_code, 'first', p.first_name, 'last', p.last_name,
    'phase', case when p.completed_at is not null then 'completed'
                  when p.started_at  is not null then 'started' else 'registered' end,
    'threshold', s.scratch_threshold, 'wedding_url', s.wedding_url, 'game', s.status,
    -- outcome leaves the database only after the card is finished
    'result', case when p.completed_at is not null then d.result_type end,
    'path',   case when p.completed_at is not null then i.storage_path end)
  from public.players p
  join public.draw_results d on d.player_id = p.id
  join public.images i on i.id = d.image_id
  cross join public.game_settings s
  where p.id = p_id
$$;

revoke all on function private.guard_draw(), private.guard_logs(), private.rate_ok(text,int,int),
  private.name_clean(text), private.glog(text,jsonb), private.player_state(uuid) from public, authenticated;

-- ───────────────────────── guest API (service_role only) ─────────────────────────
create function public.game_rate_ok(p_key text, p_limit int, p_seconds int) returns boolean
language sql security definer set search_path = '' as $$ select private.rate_ok(p_key, p_limit, p_seconds) $$;

create function public.game_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('wedding_url', s.wedding_url, 'state',
    case when s.status = 'closed' then 'closed'
         when s.status <> 'open'  then 'waiting'
         when not exists (select 1 from public.draw_results where player_id is null) then 'full'
         else 'open' end)
  from public.game_settings s
$$;

create function public.game_register(p_first text, p_last text, p_token_hash text, p_device_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_first text := private.name_clean(p_first);
  v_last  text := private.name_clean(p_last);
  v_key text; v_id uuid; v_slot int; v_status text; v_code text;
begin
  -- one registration at a time: the whole claim is a single atomic transaction
  perform pg_advisory_xact_lock(20261212);

  select id into v_id from public.players where token_hash = p_token_hash;
  if v_id is not null then return private.player_state(v_id); end if;   -- safe retry

  select status into v_status from public.game_settings;
  if v_status = 'closed' then return '{"error":"CLOSED"}'; end if;
  if v_status <> 'open'  then return '{"error":"NOT_OPEN"}'; end if;
  if v_first = '' then return '{"error":"NAME_REQUIRED"}'; end if;
  if char_length(v_first) > 40 or char_length(v_last) > 40 then return '{"error":"NAME_TOO_LONG"}'; end if;

  select slot into v_slot from public.draw_results where player_id is null order by slot limit 1 for update;
  if v_slot is null then return '{"error":"FULL"}'; end if;

  v_key := lower(btrim(v_first || ' ' || v_last));
  if exists (select 1 from public.players where name_key = v_key) then return '{"error":"NAME_TAKEN"}'; end if;

  loop
    v_code := 'PT-' || upper(substr(encode(extensions.gen_random_bytes(4), 'hex'), 1, 6));
    exit when not exists (select 1 from public.players where player_code = v_code);
  end loop;

  insert into public.players (player_code, first_name, last_name, name_key, token_hash, device_hash)
  values (v_code, v_first, v_last, v_key, p_token_hash, p_device_hash) returning id into v_id;
  update public.draw_results set player_id = v_id, claimed_at = now() where slot = v_slot;
  return private.player_state(v_id);
end $$;

create function public.game_me(p_token_hash text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select private.player_state(id) from public.players where token_hash = p_token_hash), '{"error":"NO_SESSION"}')
$$;

create function public.game_begin(p_token_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.players; v_path text;
begin
  select * into v from public.players where token_hash = p_token_hash for update;
  if v.id is null then return '{"error":"NO_SESSION"}'; end if;
  if v.started_at is null then
    if (select status from public.game_settings) <> 'open' then return '{"error":"CLOSED"}'; end if;
    update public.players set started_at = now() where id = v.id;
  end if;
  select i.storage_path into v_path from public.draw_results d join public.images i on i.id = d.image_id where d.player_id = v.id;
  return jsonb_build_object('path', v_path);
end $$;

create function public.game_complete(p_token_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.players;
begin
  select * into v from public.players where token_hash = p_token_hash for update;
  if v.id is null then return '{"error":"NO_SESSION"}'; end if;
  if v.started_at is null then return '{"error":"NOT_STARTED"}'; end if;
  if v.completed_at is null then
    update public.players set completed_at = clock_timestamp() where id = v.id;
  end if;
  return private.player_state(v.id);
end $$;

-- ───────────────────────── admin API ─────────────────────────
create function private.require_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.is_game_admin() then
    raise exception 'NOT_ADMIN' using errcode = '42501';
  end if;
end $$;
revoke all on function private.require_admin() from public, anon, authenticated;

create function public.admin_whoami() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object('email', (select email from auth.users where id = auth.uid()));
end $$;

create function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.game_settings; r jsonb;
begin
  perform private.require_admin();
  select * into s from public.game_settings;
  select jsonb_build_object(
    'status', s.status, 'capacity', s.capacity, 'threshold', s.scratch_threshold, 'wedding_url', s.wedding_url,
    'drawn_at', s.drawn_at, 'locked_at', s.locked_at, 'opened_at', s.opened_at, 'closed_at', s.closed_at,
    'registered', (select count(*) from public.players),
    'started',    (select count(*) from public.players where started_at is not null),
    'completed',  (select count(*) from public.players where completed_at is not null),
    'normal',     (select count(*) from public.players p join public.draw_results d on d.player_id = p.id
                    where p.completed_at is not null and d.result_type = 'normal'),
    'winners', (select coalesce(jsonb_object_agg(d.result_type, jsonb_build_object(
                  'code', p.player_code, 'name', btrim(p.first_name || ' ' || p.last_name),
                  'completed_at', p.completed_at)), '{}')
                from public.draw_results d join public.players p on p.id = d.player_id
                -- a winner is shown once revealed; an unscratched one only after the game is closed
                where d.result_type <> 'normal' and (p.completed_at is not null or s.status = 'closed')),
    'images', (select jsonb_build_object('total', count(*), 'bride', count(*) filter (where kind='bride'),
                'groom', count(*) filter (where kind='groom'), 'normal', count(*) filter (where kind='normal')) from public.images),
    'times', (select coalesce(jsonb_agg(extract(epoch from registered_at)::bigint order by registered_at), '[]') from public.players),
    'logs', (select coalesce(jsonb_agg(l order by l.id desc), '[]') from
              (select id, actor_email, action, details - 'snapshot' as details, created_at
               from public.game_logs order by id desc limit 40) l)
  ) into r;
  return r;
end $$;

create function public.admin_players() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'code', p.player_code, 'first', p.first_name, 'last', p.last_name,
      'registered_at', p.registered_at, 'started_at', p.started_at, 'completed_at', p.completed_at,
      'result', case when p.completed_at is not null then d.result_type end,
      'same_device', (select count(*) from public.players q where q.device_hash = p.device_hash)
    ) order by p.registered_at), '[]')
    from public.players p left join public.draw_results d on d.player_id = p.id);
end $$;

create function public.admin_images() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'path', storage_path, 'bytes', bytes,
      'width', width, 'height', height) order by case kind when 'bride' then 0 when 'groom' then 1 else 2 end, created_at, id), '[]')
    from public.images);
end $$;

-- p_id null = add; otherwise replace the file. Returns {id, old_path}.
create function public.admin_image_save(p_id uuid, p_kind text, p_path text, p_bytes int, p_width int, p_height int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_status text; v_old text; v_id uuid := p_id;
begin
  perform private.require_admin();
  perform pg_advisory_xact_lock(20261212);
  select status into v_status from public.game_settings;
  if p_path !~ '^[0-9a-f-]{36}\.(jpg|png|webp)$' then raise exception 'BAD_PATH'; end if;
  if p_id is null then
    if v_status <> 'draft' then raise exception 'IMAGES_LOCKED'; end if;
    if (select count(*) from public.images) >= 20 then raise exception 'IMAGE_LIMIT'; end if;
    if p_kind in ('bride','groom') then update public.images set kind = 'normal' where kind = p_kind; end if;
    insert into public.images (kind, storage_path, bytes, width, height)
    values (p_kind, p_path, p_bytes, p_width, p_height) returning id into v_id;
  else
    if v_status in ('open','closed') then raise exception 'IMAGES_LOCKED'; end if;
    select storage_path into v_old from public.images where id = p_id for update;
    if v_old is null then raise exception 'IMAGE_NOT_FOUND'; end if;
    update public.images set storage_path = p_path, bytes = p_bytes, width = p_width, height = p_height, updated_at = now() where id = p_id;
  end if;
  perform private.glog(case when p_id is null then 'image_add' else 'image_replace' end, jsonb_build_object('image', v_id));
  return jsonb_build_object('id', v_id, 'old_path', v_old);
end $$;

create function public.admin_image_kind(p_id uuid, p_kind text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  perform pg_advisory_xact_lock(20261212);
  if (select status from public.game_settings) <> 'draft' then raise exception 'IMAGES_LOCKED'; end if;
  if p_kind in ('bride','groom') then update public.images set kind = 'normal' where kind = p_kind and id <> p_id; end if;
  update public.images set kind = p_kind, updated_at = now() where id = p_id;
  if not found then raise exception 'IMAGE_NOT_FOUND'; end if;
  perform private.glog('image_kind', jsonb_build_object('image', p_id, 'kind', p_kind));
  return '{"ok":true}';
end $$;

create function public.admin_image_delete(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_old text;
begin
  perform private.require_admin();
  perform pg_advisory_xact_lock(20261212);
  if (select status from public.game_settings) <> 'draft' then raise exception 'IMAGES_LOCKED'; end if;
  delete from public.images where id = p_id returning storage_path into v_old;
  if v_old is null then raise exception 'IMAGE_NOT_FOUND'; end if;
  perform private.glog('image_delete', jsonb_build_object('image', p_id));
  return jsonb_build_object('old_path', v_old);
end $$;

create function public.admin_settings(p_capacity int, p_threshold int, p_wedding_url text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.game_settings;
begin
  perform private.require_admin();
  perform pg_advisory_xact_lock(20261212);
  select * into s from public.game_settings for update;
  if p_capacity <> s.capacity and s.status <> 'draft' then raise exception 'CAPACITY_LOCKED'; end if;
  update public.game_settings set capacity = p_capacity, scratch_threshold = p_threshold,
    wedding_url = btrim(coalesce(p_wedding_url,'')), updated_at = now() where id = 1;
  perform private.glog('settings', jsonb_build_object('capacity', p_capacity, 'threshold', p_threshold, 'wedding_url', p_wedding_url));
  return '{"ok":true}';
end $$;

create function public.admin_game(p_action text, p_token text default null, p_phrase text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.game_settings; v_normals uuid[]; v_snap jsonb; v_token text; n int; b int; g int;
begin
  perform private.require_admin();
  perform pg_advisory_xact_lock(20261212);
  select * into s from public.game_settings for update;

  if p_action = 'generate' then
    if s.status not in ('draft','drawn') then raise exception 'BAD_STATE'; end if;
    if (select count(*) from public.images) <> 20
       or (select count(*) from public.images where kind='bride') <> 1
       or (select count(*) from public.images where kind='groom') <> 1 then raise exception 'IMAGES_INCOMPLETE'; end if;
    if exists (select 1 from public.players) then raise exception 'PLAYERS_EXIST'; end if;
    select array_agg(id order by extensions.gen_random_bytes(16)) into v_normals from public.images where kind='normal';
    perform set_config('game.draw_write', 'on', true);
    delete from public.draw_results where true;
    insert into public.draw_results (slot, result_type, image_id)
    select (row_number() over (order by r))::int, kind, image_id from (
      select kind, image_id, extensions.gen_random_bytes(16) as r from (
        select kind, id as image_id from public.images where kind in ('bride','groom')
        union all
        select 'normal', v_normals[1 + (k % array_length(v_normals,1))] from generate_series(0, s.capacity - 3) k
      ) pool
    ) shuffled;
    perform set_config('game.draw_write', 'off', true);
    select count(*), count(*) filter (where result_type='bride'), count(*) filter (where result_type='groom')
      into n, b, g from public.draw_results;
    if n <> s.capacity or b <> 1 or g <> 1 then raise exception 'DRAW_FAILED'; end if;
    update public.game_settings set status='drawn', drawn_at=now(), updated_at=now() where id = 1;

  elsif p_action = 'lock' then
    if s.status <> 'drawn' then raise exception 'BAD_STATE'; end if;
    update public.game_settings set status='locked', locked_at=now(), updated_at=now() where id = 1;

  elsif p_action = 'open' then
    if s.status not in ('locked','closed') then raise exception 'BAD_STATE'; end if;
    if (select count(*) from public.draw_results) <> s.capacity then raise exception 'DRAW_FAILED'; end if;
    update public.game_settings set status='open', opened_at=coalesce(opened_at, now()), closed_at=null, updated_at=now() where id = 1;

  elsif p_action = 'close' then
    if s.status <> 'open' then raise exception 'BAD_STATE'; end if;
    update public.game_settings set status='closed', closed_at=now(), updated_at=now() where id = 1;

  elsif p_action = 'reset_request' then
    v_token := encode(extensions.gen_random_bytes(16), 'hex');
    update public.game_settings set reset_token_hash = encode(extensions.digest(v_token,'sha256'),'hex'), reset_requested_at = now() where id = 1;
    perform private.glog('reset_request');
    return jsonb_build_object('token', v_token);

  elsif p_action = 'reset_confirm' then
    if s.reset_token_hash is null or s.reset_requested_at < now() - interval '3 minutes'
       or s.reset_token_hash <> encode(extensions.digest(coalesce(p_token,''),'sha256'),'hex') then raise exception 'RESET_EXPIRED'; end if;
    if upper(btrim(coalesce(p_phrase,''))) <> 'RESET PALM & TOEY' then raise exception 'RESET_PHRASE'; end if;
    -- keep everything in the audit log before clearing, so a mistaken reset stays recoverable
    select jsonb_build_object(
      'settings', to_jsonb(s) - 'reset_token_hash',
      'players', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from public.players p),
      'draw',    (select coalesce(jsonb_agg(to_jsonb(d)), '[]') from public.draw_results d)) into v_snap;
    perform private.glog('reset', jsonb_build_object('from_status', s.status,
      'players', jsonb_array_length(v_snap->'players'), 'snapshot', v_snap));
    perform set_config('game.draw_write', 'on', true);
    delete from public.draw_results where true;
    perform set_config('game.draw_write', 'off', true);
    delete from public.players where true;
    update public.game_settings set status='draft', drawn_at=null, locked_at=null, opened_at=null, closed_at=null,
      reset_token_hash=null, reset_requested_at=null, updated_at=now() where id = 1;
    return '{"ok":true}';
  else
    raise exception 'BAD_ACTION';
  end if;

  perform private.glog(p_action, jsonb_build_object('from_status', s.status));
  return '{"ok":true}';
end $$;

-- Give a guest who lost their browser session a new link to the SAME slot.
create function public.admin_player_recover(p_id uuid, p_token_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.players set token_hash = p_token_hash where id = p_id;
  if not found then raise exception 'PLAYER_NOT_FOUND'; end if;
  perform private.glog('player_recover', jsonb_build_object('player', p_id));
  return '{"ok":true}';
end $$;

create function public.admin_log_export(p_kind text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  perform private.glog('export', jsonb_build_object('kind', left(p_kind, 20)));
  return '{"ok":true}';
end $$;

-- ───────────────────────── grants ─────────────────────────
revoke all on function public.game_rate_ok(text,int,int), public.game_status(), public.game_register(text,text,text,text),
  public.game_me(text), public.game_begin(text), public.game_complete(text) from public, anon, authenticated;
grant execute on function public.game_rate_ok(text,int,int), public.game_status(), public.game_register(text,text,text,text),
  public.game_me(text), public.game_begin(text), public.game_complete(text) to service_role;

revoke all on function public.admin_whoami(), public.admin_overview(), public.admin_players(), public.admin_images(),
  public.admin_image_save(uuid,text,text,int,int,int), public.admin_image_kind(uuid,text), public.admin_image_delete(uuid),
  public.admin_settings(int,int,text), public.admin_game(text,text,text), public.admin_player_recover(uuid,text),
  public.admin_log_export(text) from public, anon;
grant execute on function public.admin_whoami(), public.admin_overview(), public.admin_players(), public.admin_images(),
  public.admin_image_save(uuid,text,text,int,int,int), public.admin_image_kind(uuid,text), public.admin_image_delete(uuid),
  public.admin_settings(int,int,text), public.admin_game(text,text,text), public.admin_player_recover(uuid,text),
  public.admin_log_export(text) to authenticated;

-- ───────────────────────── storage (private bucket, no client policies) ─────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('game-images', 'game-images', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
