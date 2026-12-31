-- Lo mismo que ya está aplicado en el proyecto "trabel" de Supabase.
create schema if not exists privado;
revoke all on schema privado from public, anon;
grant usage on schema privado to authenticated;

-- Un atlas por persona
create table public.atlas (
  usuario uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  datos jsonb not null check (jsonb_typeof(datos) = 'object' and octet_length(datos::text) < 2000000),
  version integer not null default 1,
  actualizado timestamptz not null default now()
);
alter table public.atlas enable row level security;
revoke all on public.atlas from anon, authenticated;
grant select, insert, update, delete on public.atlas to authenticated;
create policy "leer lo propio" on public.atlas for select to authenticated using ((select auth.uid()) = usuario);
create policy "crear lo propio" on public.atlas for insert to authenticated with check ((select auth.uid()) = usuario);
create policy "cambiar lo propio" on public.atlas for update to authenticated using ((select auth.uid()) = usuario) with check ((select auth.uid()) = usuario);
create policy "borrar lo propio" on public.atlas for delete to authenticated using ((select auth.uid()) = usuario);

-- Fotos: cajón privado, cada persona en su carpeta, con tope de cantidad
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 2097152, array['image/jpeg']);

create function privado.cabe_otra_foto() returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) < 200 from storage.objects
  where bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text;
$$;
revoke all on function privado.cabe_otra_foto() from public, anon;
grant execute on function privado.cabe_otra_foto() to authenticated;

create policy "fotos: ver las propias" on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "fotos: subir a la carpeta propia" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select privado.cabe_otra_foto()));
create policy "fotos: borrar las propias" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Eliminar la propia cuenta (el atlas se va con ella; las fotos las borra antes la página)
create function public.borrar_cuenta() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sin sesión'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.borrar_cuenta() from public, anon;
grant execute on function public.borrar_cuenta() to authenticated;
