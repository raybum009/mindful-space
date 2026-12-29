alter table public.articles
  add column view_count bigint not null default 0 check (view_count >= 0);

create index articles_popular_idx
  on public.articles (view_count desc, published_at desc)
  where status = 'published';

create table public.article_views (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.articles (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  viewed_on date not null default current_date,
  created_at timestamptz not null default now(),
  unique (article_id, user_id, viewed_on)
);

create index article_views_article_day_idx
  on public.article_views (article_id, viewed_on desc);

alter table public.article_views enable row level security;
revoke all on public.article_views from public, anon, authenticated;
grant insert on public.article_views to authenticated;

create policy article_views_insert_self_published
on public.article_views for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.articles
    where public.articles.id = article_id
      and public.articles.status = 'published'
  )
);

create or replace function public.record_article_view(p_article_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  viewer_id uuid := (select auth.uid());
begin
  if viewer_id is null then
    return false;
  end if;

  insert into public.article_views (article_id, user_id)
  select public.articles.id, viewer_id
  from public.articles
  where public.articles.id = p_article_id
    and public.articles.status = 'published'
  on conflict (article_id, user_id, viewed_on) do nothing;

  if not found then
    return false;
  end if;

  update public.articles
  set view_count = view_count + 1
  where id = p_article_id
    and status = 'published';

  return found;
end;
$$;

create or replace function public.admin_broadcast_notification(
  p_title text,
  p_message text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  inserted_count integer;
begin
  if not public.is_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  if char_length(trim(p_title)) not between 1 and 160
     or char_length(trim(p_message)) not between 1 and 1000 then
    raise exception 'Notification title or message is invalid' using errcode = '22023';
  end if;

  insert into public.notifications (user_id, title, message, type)
  select id, trim(p_title), trim(p_message), 'system'
  from public.profiles
  where role = 'user';
  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;

revoke all on function public.record_article_view(uuid) from public, anon;
revoke all on function public.admin_broadcast_notification(text, text) from public, anon;
grant execute on function public.record_article_view(uuid) to authenticated;
grant execute on function public.admin_broadcast_notification(text, text) to authenticated;
