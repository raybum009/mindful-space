create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  email text,
  avatar_url text,
  role text not null default 'user' check (role in ('user', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index profiles_email_lower_uidx
  on public.profiles (lower(email))
  where email is not null;

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null default 'Percakapan baru' check (char_length(title) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  sender text not null check (sender in ('user', 'mindy')),
  message text not null check (char_length(message) between 1 and 4000),
  created_at timestamptz not null default now(),
  constraint chat_messages_conversation_owner_fk
    foreign key (conversation_id, user_id)
    references public.conversations (id, user_id)
    on delete cascade
);

create table public.moods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  mood text not null check (mood in ('very_happy', 'happy', 'neutral', 'sad', 'anxious', 'stressed')),
  note text not null default '' check (char_length(note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.articles (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 180),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  category text not null check (category in (
    'Mental Health', 'Self Improvement', 'Stress Management', 'Anxiety', 'Emotional Wellness'
  )),
  excerpt text not null check (char_length(excerpt) between 1 and 500),
  content text not null check (char_length(content) between 1 and 50000),
  image_url text,
  author_id uuid references public.profiles (id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'published' or published_at is not null)
);

create table public.counseling_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  topic text not null check (char_length(topic) between 3 and 120),
  description text not null check (char_length(description) between 10 and 4000),
  preferred_date date,
  preferred_time time,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'cancelled', 'completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

create table public.counseling_schedules (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  counselor_name text not null check (char_length(counselor_name) between 2 and 120),
  schedule_date date not null,
  schedule_time time not null,
  meeting_link text check (meeting_link is null or meeting_link ~ '^https://'),
  status text not null default 'scheduled'
    check (status in ('scheduled', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint counseling_schedules_request_owner_fk
    foreign key (request_id, user_id)
    references public.counseling_requests (id, user_id)
    on delete cascade,
  constraint counseling_schedules_no_overlap
    exclude using gist (
      tsrange(
        schedule_date + schedule_time,
        schedule_date + schedule_time + interval '60 minutes',
        '[)'
      ) with &&
    ) where (status = 'scheduled')
);

create unique index counseling_schedules_one_active_per_request_uidx
  on public.counseling_schedules (request_id)
  where status = 'scheduled';

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  message text not null check (char_length(message) between 1 and 1000),
  type text not null check (type in ('counseling', 'appointment', 'system')),
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  action text not null check (char_length(action) between 1 and 80),
  description text not null default '' check (char_length(description) <= 500),
  created_at timestamptz not null default now()
);

create index conversations_user_updated_idx
  on public.conversations (user_id, updated_at desc);
create index chat_messages_conversation_created_idx
  on public.chat_messages (conversation_id, created_at);
create index moods_user_created_idx
  on public.moods (user_id, created_at desc);
create index articles_published_idx
  on public.articles (published_at desc)
  where status = 'published';
create index counseling_requests_user_created_idx
  on public.counseling_requests (user_id, created_at desc);
create index counseling_requests_status_created_idx
  on public.counseling_requests (status, created_at desc);
create index counseling_schedules_user_date_idx
  on public.counseling_schedules (user_id, schedule_date, schedule_time);
create index notifications_user_created_idx
  on public.notifications (user_id, created_at desc);
create index activity_logs_user_created_idx
  on public.activity_logs (user_id, created_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

create trigger conversations_set_updated_at
before update on public.conversations
for each row execute function public.set_updated_at();

create trigger moods_set_updated_at
before update on public.moods
for each row execute function public.set_updated_at();

create trigger articles_set_updated_at
before update on public.articles
for each row execute function public.set_updated_at();

create trigger counseling_requests_set_updated_at
before update on public.counseling_requests
for each row execute function public.set_updated_at();

create trigger counseling_schedules_set_updated_at
before update on public.counseling_schedules
for each row execute function public.set_updated_at();

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, email)
  values (
    new.id,
    left(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), 120),
    new.email
  )
  on conflict (id) do update
  set full_name = excluded.full_name,
      email = excluded.email;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_auth_user();

create or replace function public.sync_auth_user_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles
  set email = new.email
  where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_email_updated
after update of email on auth.users
for each row
when (old.email is distinct from new.email)
execute function public.sync_auth_user_email();

insert into public.profiles (id, full_name, email)
select
  users.id,
  left(trim(coalesce(users.raw_user_meta_data ->> 'full_name', '')), 120),
  users.email
from auth.users as users
on conflict (id) do update
set email = excluded.email;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  );
$$;

create or replace function public.log_user_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  activity_action text := tg_argv[0];
  activity_description text := tg_argv[1];
  activity_user_id uuid;
begin
  activity_user_id := new.user_id;
  insert into public.activity_logs (user_id, action, description)
  values (activity_user_id, activity_action, activity_description);
  return new;
end;
$$;

create trigger mood_activity_log
after insert on public.moods
for each row execute function public.log_user_activity('mood_saved', 'Catatan suasana hati dibuat');

create trigger counseling_request_activity_log
after insert on public.counseling_requests
for each row execute function public.log_user_activity('counseling_requested', 'Permintaan konseling dibuat');

create or replace function public.create_counseling_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'counseling_requests' then
    if old.status is distinct from new.status and new.status in ('approved', 'rejected') then
      insert into public.notifications (user_id, title, message, type)
      values (
        new.user_id,
        case when new.status = 'approved' then 'Permintaan disetujui' else 'Permintaan belum dapat disetujui' end,
        case when new.status = 'approved'
          then 'Permintaan konselingmu disetujui. Periksa jadwal untuk informasi selanjutnya.'
          else 'Permintaan konselingmu belum dapat disetujui. Silakan hubungi tim kami jika perlu.'
        end,
        'counseling'
      );
      insert into public.activity_logs (user_id, action, description)
      values (new.user_id, 'counseling_status_changed', 'Status permintaan konseling diperbarui');
    end if;
  elsif tg_table_name = 'counseling_schedules' then
    insert into public.notifications (user_id, title, message, type)
    values (
      new.user_id,
      'Jadwal konseling dibuat',
      'Jadwal konselingmu telah diatur. Buka halaman konseling untuk melihat detailnya.',
      'appointment'
    );
    insert into public.activity_logs (user_id, action, description)
    values (new.user_id, 'appointment_scheduled', 'Jadwal konseling dibuat');
  end if;
  return new;
end;
$$;

create trigger counseling_request_notification
after update of status on public.counseling_requests
for each row execute function public.create_counseling_notification();

create trigger counseling_schedule_notification
after insert on public.counseling_schedules
for each row execute function public.create_counseling_notification();

create or replace function public.cancel_counseling_request(p_request_id uuid)
returns public.counseling_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated_request public.counseling_requests;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  update public.counseling_requests
  set status = 'cancelled'
  where id = p_request_id
    and user_id = (select auth.uid())
    and status = 'pending'
  returning * into updated_request;

  if not found then
    raise exception 'Only your pending counseling requests can be cancelled' using errcode = 'P0002';
  end if;

  return updated_request;
end;
$$;

create or replace function public.review_counseling_request(
  p_request_id uuid,
  p_status text
)
returns public.counseling_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated_request public.counseling_requests;
begin
  if not public.is_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  if p_status not in ('approved', 'rejected') then
    raise exception 'Status must be approved or rejected' using errcode = '22023';
  end if;

  update public.counseling_requests
  set status = p_status
  where id = p_request_id
    and status = 'pending'
  returning * into updated_request;

  if not found then
    raise exception 'Pending counseling request not found' using errcode = 'P0002';
  end if;

  return updated_request;
end;
$$;

create or replace function public.create_counseling_schedule(
  p_request_id uuid,
  p_counselor_name text,
  p_schedule_date date,
  p_schedule_time time,
  p_meeting_link text default null
)
returns public.counseling_schedules
language plpgsql
security definer
set search_path = ''
as $$
declare
  request_row public.counseling_requests;
  new_schedule public.counseling_schedules;
begin
  if not public.is_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  if char_length(trim(p_counselor_name)) not between 2 and 120 then
    raise exception 'Counselor name is invalid' using errcode = '22023';
  end if;
  if p_schedule_date is null or p_schedule_time is null then
    raise exception 'Schedule date and time are required' using errcode = '22023';
  end if;
  if p_meeting_link is not null and p_meeting_link !~ '^https://' then
    raise exception 'Meeting link must use HTTPS' using errcode = '22023';
  end if;

  select *
  into request_row
  from public.counseling_requests
  where id = p_request_id
    and status = 'approved'
  for update;

  if not found then
    raise exception 'An approved counseling request is required' using errcode = 'P0002';
  end if;

  insert into public.counseling_schedules (
    request_id, user_id, counselor_name, schedule_date, schedule_time, meeting_link
  )
  values (
    request_row.id, request_row.user_id, trim(p_counselor_name),
    p_schedule_date, p_schedule_time, nullif(trim(p_meeting_link), '')
  )
  returning * into new_schedule;

  return new_schedule;
exception
  when exclusion_violation then
    raise exception 'Jadwal bertabrakan dengan sesi lain (durasi sesi 60 menit)' using errcode = '23P01';
end;
$$;

create or replace function public.update_counseling_schedule_status(
  p_schedule_id uuid,
  p_status text
)
returns public.counseling_schedules
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated_schedule public.counseling_schedules;
begin
  if not public.is_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  if p_status not in ('scheduled', 'completed', 'cancelled') then
    raise exception 'Invalid schedule status' using errcode = '22023';
  end if;

  update public.counseling_schedules
  set status = p_status
  where id = p_schedule_id
  returning * into updated_schedule;

  if not found then
    raise exception 'Counseling schedule not found' using errcode = 'P0002';
  end if;

  return updated_schedule;
end;
$$;

create or replace function public.set_user_role(
  p_user_id uuid,
  p_role text
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated_profile public.profiles;
begin
  if not public.is_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  if p_role not in ('user', 'admin') then
    raise exception 'Invalid role' using errcode = '22023';
  end if;
  if p_user_id = (select auth.uid()) and p_role <> 'admin' then
    raise exception 'You cannot remove your own admin role' using errcode = '42501';
  end if;

  update public.profiles
  set role = p_role
  where id = p_user_id
  returning * into updated_profile;

  if not found then
    raise exception 'Profile not found' using errcode = 'P0002';
  end if;

  return updated_profile;
end;
$$;

create or replace function public.get_admin_dashboard_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'moods', (select count(*) from public.moods),
    'articles', (select count(*) from public.articles),
    'pendingRequests', (
      select count(*) from public.counseling_requests where status = 'pending'
    ),
    'upcomingSchedules', (
      select count(*) from public.counseling_schedules
      where status = 'scheduled' and schedule_date >= current_date
    ),
    'moodsByCategory', coalesce((
      select jsonb_agg(jsonb_build_object('mood', mood, 'count', mood_count) order by mood)
      from (
        select mood, count(*) as mood_count
        from public.moods
        group by mood
      ) as mood_stats
    ), '[]'::jsonb)
  );
end;
$$;

alter table public.profiles enable row level security;
alter table public.conversations enable row level security;
alter table public.chat_messages enable row level security;
alter table public.moods enable row level security;
alter table public.articles enable row level security;
alter table public.counseling_requests enable row level security;
alter table public.counseling_schedules enable row level security;
alter table public.notifications enable row level security;
alter table public.activity_logs enable row level security;

revoke all on public.profiles, public.conversations, public.chat_messages, public.moods,
  public.articles, public.counseling_requests, public.counseling_schedules,
  public.notifications, public.activity_logs from public, anon, authenticated;

grant select on public.profiles to authenticated;
grant update (full_name, avatar_url) on public.profiles to authenticated;
grant select, insert, update, delete on public.conversations to authenticated;
grant select, insert on public.chat_messages to authenticated;
grant select, insert, update, delete on public.moods to authenticated;
grant select on public.articles to anon, authenticated;
grant insert, update, delete on public.articles to authenticated;
grant select, insert on public.counseling_requests to authenticated;
grant select on public.counseling_schedules to authenticated;
grant select, update (is_read) on public.notifications to authenticated;
grant select on public.activity_logs to authenticated;

create policy profiles_read_self_or_admin
on public.profiles for select to authenticated
using (id = (select auth.uid()) or (select public.is_admin()));

create policy profiles_update_self
on public.profiles for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

create policy conversations_owner_all
on public.conversations for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy chat_messages_owner_read
on public.chat_messages for select to authenticated
using (user_id = (select auth.uid()));

create policy chat_messages_owner_insert
on public.chat_messages for insert to authenticated
with check (user_id = (select auth.uid()));

create policy moods_owner_all
on public.moods for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy articles_published_read
on public.articles for select to anon, authenticated
using (status = 'published' or (select public.is_admin()));

create policy articles_admin_insert
on public.articles for insert to authenticated
with check ((select public.is_admin()));

create policy articles_admin_update
on public.articles for update to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

create policy articles_admin_delete
on public.articles for delete to authenticated
using ((select public.is_admin()));

create policy counseling_requests_read_self_or_admin
on public.counseling_requests for select to authenticated
using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy counseling_requests_insert_self
on public.counseling_requests for insert to authenticated
with check (user_id = (select auth.uid()) and status = 'pending');

create policy counseling_schedules_read_self_or_admin
on public.counseling_schedules for select to authenticated
using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy notifications_read_self
on public.notifications for select to authenticated
using (user_id = (select auth.uid()));

create policy notifications_update_read_self
on public.notifications for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy activity_logs_read_self_or_admin
on public.activity_logs for select to authenticated
using (user_id = (select auth.uid()) or (select public.is_admin()));

revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.handle_new_auth_user() from public, anon, authenticated;
revoke all on function public.sync_auth_user_email() from public, anon, authenticated;
revoke all on function public.log_user_activity() from public, anon, authenticated;
revoke all on function public.create_counseling_notification() from public, anon, authenticated;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

revoke all on function public.cancel_counseling_request(uuid) from public, anon;
revoke all on function public.review_counseling_request(uuid, text) from public, anon;
revoke all on function public.create_counseling_schedule(uuid, text, date, time, text) from public, anon;
revoke all on function public.update_counseling_schedule_status(uuid, text) from public, anon;
revoke all on function public.set_user_role(uuid, text) from public, anon;
revoke all on function public.get_admin_dashboard_stats() from public, anon;
grant execute on function public.cancel_counseling_request(uuid) to authenticated;
grant execute on function public.review_counseling_request(uuid, text) to authenticated;
grant execute on function public.create_counseling_schedule(uuid, text, date, time, text) to authenticated;
grant execute on function public.update_counseling_schedule_status(uuid, text) to authenticated;
grant execute on function public.set_user_role(uuid, text) to authenticated;
grant execute on function public.get_admin_dashboard_stats() to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('article-images', 'article-images', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy avatars_read_owner_or_admin
on storage.objects for select to authenticated
using (
  bucket_id = 'avatars'
  and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or (select public.is_admin())
  )
);

create policy avatars_insert_owner
on storage.objects for insert to authenticated
with check (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy avatars_update_owner
on storage.objects for update to authenticated
using (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = (select auth.uid())::text
)
with check (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy avatars_delete_owner
on storage.objects for delete to authenticated
using (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy article_images_read_published
on storage.objects for select to anon, authenticated
using (
  bucket_id = 'article-images'
  and exists (
    select 1
    from public.articles
    where public.articles.status = 'published'
      and public.articles.image_url = storage.objects.name
  )
);

create policy article_images_admin_insert
on storage.objects for insert to authenticated
with check (bucket_id = 'article-images' and (select public.is_admin()));

create policy article_images_admin_update
on storage.objects for update to authenticated
using (bucket_id = 'article-images' and (select public.is_admin()))
with check (bucket_id = 'article-images' and (select public.is_admin()));

create policy article_images_admin_delete
on storage.objects for delete to authenticated
using (bucket_id = 'article-images' and (select public.is_admin()));
