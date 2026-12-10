-- Adds the guest's chosen team. Does not touch the draw, its results or existing players.
alter table public.players add column team text check (team in ('groom','bride'));

-- Wraps the existing registration (same atomic claim) and records the team once.
create function public.game_register(p_first text, p_last text, p_token_hash text, p_device_hash text, p_team text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  if p_team is null or p_team not in ('groom','bride') then return '{"error":"TEAM_REQUIRED"}'; end if;
  r := public.game_register(p_first, p_last, p_token_hash, p_device_hash);
  if r ? 'code' then
    update public.players set team = p_team where token_hash = p_token_hash and team is null;
  end if;
  return r;
end $$;
revoke all on function public.game_register(text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.game_register(text,text,text,text,text) to service_role;

do $$
declare src text; patched text;
begin
  src := pg_get_functiondef('public.admin_overview()'::regprocedure);
  patched := replace(src, '''registered'', (select count(*) from public.players),',
    '''registered'', (select count(*) from public.players),
    ''team_groom'', (select count(*) from public.players where team = ''groom''),
    ''team_bride'', (select count(*) from public.players where team = ''bride''),');
  if patched = src then raise exception 'overview patch failed'; end if;
  execute patched;
  src := pg_get_functiondef('public.admin_players()'::regprocedure);
  patched := replace(src, '''last'', p.last_name,', '''last'', p.last_name, ''team'', p.team,');
  if patched = src then raise exception 'players patch failed'; end if;
  execute patched;
end $$;
