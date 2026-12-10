-- Let several image slots share one uploaded file, and keep a file while any slot still uses it.
alter table public.images drop constraint images_storage_path_key;
do $$
declare f regprocedure; src text; patched text;
begin
  foreach f in array array['public.admin_image_save(uuid,text,text,integer,integer,integer)'::regprocedure, 'public.admin_image_delete(uuid)'::regprocedure] loop
    src := pg_get_functiondef(f);
    patched := replace(src, '''old_path'', v_old)', '''old_path'', case when not exists (select 1 from public.images where storage_path = v_old) then v_old end)');
    if patched = src then raise exception 'patch failed for %', f; end if;
    execute patched;
  end loop;
end $$;
