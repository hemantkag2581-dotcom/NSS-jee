insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ai-paper-imports', 'ai-paper-imports', false, 15728640, array['application/pdf'])
on conflict (id) do update set public=false, file_size_limit=15728640, allowed_mime_types=array['application/pdf'];

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('nss-question-images', 'nss-question-images', true, 5242880, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set public=true, file_size_limit=5242880, allowed_mime_types=array['image/png','image/jpeg','image/webp'];

drop policy if exists "Admins upload own AI paper PDFs" on storage.objects;
create policy "Admins upload own AI paper PDFs" on storage.objects
  for insert to authenticated with check (
    bucket_id='ai-paper-imports' and public.is_admin()
    and (storage.foldername(name))[1]=auth.uid()::text
  );

drop policy if exists "Admins delete own AI paper PDFs" on storage.objects;
create policy "Admins delete own AI paper PDFs" on storage.objects
  for delete to authenticated using (
    bucket_id='ai-paper-imports' and public.is_admin()
    and (storage.foldername(name))[1]=auth.uid()::text
  );

drop policy if exists "Admins upload question images" on storage.objects;
create policy "Admins upload question images" on storage.objects
  for insert to authenticated with check (
    bucket_id='nss-question-images' and public.is_admin()
    and (storage.foldername(name))[1]='ai-imports'
    and (storage.foldername(name))[2]=auth.uid()::text
  );

drop policy if exists "Public read question images" on storage.objects;
create policy "Public read question images" on storage.objects
  for select to public using (bucket_id='nss-question-images');

drop policy if exists "Admins delete question images" on storage.objects;
create policy "Admins delete question images" on storage.objects
  for delete to authenticated using (
    bucket_id='nss-question-images' and public.is_admin()
    and (storage.foldername(name))[1]='ai-imports'
    and (storage.foldername(name))[2]=auth.uid()::text
  );

notify pgrst, 'reload schema';
