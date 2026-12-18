create table if not exists public.site_content (
  content_key text primary key check (content_key in ('gallery','about','mentorship')),
  content jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

alter table public.site_content enable row level security;
grant select, insert, update, delete on public.site_content to authenticated;

drop policy if exists "Signed-in users read site content" on public.site_content;
create policy "Signed-in users read site content" on public.site_content
  for select to authenticated using (true);

drop policy if exists "Admins manage site content" on public.site_content;
create policy "Admins manage site content" on public.site_content
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

insert into public.site_content (content_key, content) values
  ('gallery', '{"title":"Moments from our work","description":"Photos from NSS JEE Cell events and initiatives.","items":[]}'),
  ('about', '{"eyebrow":"ABOUT NSS JEE CELL","heading":"Students helping students move forward.","body":"NSS JEE Cell, IIT Roorkee works to make quality JEE preparation more accessible. This platform is a student-led effort to bring structured practice and useful guidance to aspirants.","contact_email":"nssjeecell@iitr.ac.in"}'),
  ('mentorship', '{"eyebrow":"MENTORSHIP PROGRAMS","heading":"Guidance from someone who has been there.","description":"Register your interest in mentorship and learning resources from NSS JEE Cell.","program_details":"Program details will be shared by NSS JEE Cell.","eligibility":"Details will be shared by NSS JEE Cell.","schedule":"Schedule will be shared by NSS JEE Cell.","registration_enabled":true}')
on conflict (content_key) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('nss-gallery', 'nss-gallery', true, 5242880, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set public=true, file_size_limit=5242880, allowed_mime_types=array['image/png','image/jpeg','image/webp'];

drop policy if exists "Admins upload own gallery photos" on storage.objects;
create policy "Admins upload own gallery photos" on storage.objects
  for insert to authenticated with check (
    bucket_id='nss-gallery' and public.is_admin()
    and (storage.foldername(name))[1]=auth.uid()::text
  );

drop policy if exists "Public read gallery photos" on storage.objects;
create policy "Public read gallery photos" on storage.objects
  for select to public using (bucket_id='nss-gallery');

drop policy if exists "Admins delete own gallery photos" on storage.objects;
create policy "Admins delete own gallery photos" on storage.objects
  for delete to authenticated using (
    bucket_id='nss-gallery' and public.is_admin()
    and (storage.foldername(name))[1]=auth.uid()::text
  );

notify pgrst, 'reload schema';
