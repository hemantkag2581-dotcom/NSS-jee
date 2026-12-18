drop policy if exists "Admins delete own gallery photos" on storage.objects;
drop policy if exists "Admins delete gallery photos" on storage.objects;
create policy "Admins delete gallery photos" on storage.objects
  for delete to authenticated using (
    bucket_id='nss-gallery' and public.is_admin()
  );

notify pgrst, 'reload schema';
