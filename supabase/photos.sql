-- FORGE progress photos. Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- A private bucket: nothing in it is public, and every account can only read and
-- write files under its own folder (<user id>/...). FORGE encrypts each photo on the
-- device before upload, so the bucket only ever holds encrypted bytes.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['application/octet-stream'])
on conflict (id) do update
  set public = false, file_size_limit = 5242880, allowed_mime_types = array['application/octet-stream'];

drop policy if exists "forge photos select" on storage.objects;
drop policy if exists "forge photos insert" on storage.objects;
drop policy if exists "forge photos update" on storage.objects;
drop policy if exists "forge photos delete" on storage.objects;

create policy "forge photos select" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "forge photos insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "forge photos update" on storage.objects for update to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "forge photos delete" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
