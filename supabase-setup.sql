-- ============================================================================
-- 오늘의 옷장 · Supabase 무료 클라우드 동기화 초기 설정 SQL
-- Supabase Dashboard → SQL Editor → New query → 전체 복사/붙여넣기 → Run
-- ============================================================================

-- 1. 옷장 JSON 동기화 테이블 생성 (동기화 키 기반, 목록 조회 차단)
create table if not exists public.wardrobe_sync (
  sync_key text primary key check (char_length(sync_key) >= 8),
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.wardrobe_sync enable row level security;

-- 직접 테이블 SELECT/INSERT는 막고 아래 RPC 함수로만 정확한 sync_key 접근 허용
drop policy if exists "deny_direct_access" on public.wardrobe_sync;

-- 2. RPC: 옷장 데이터 불러오기
create or replace function public.get_wardrobe(p_sync_key text)
returns table (data jsonb, updated_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_sync_key is null or char_length(trim(p_sync_key)) < 8 then
    raise exception 'sync_key must be at least 8 characters';
  end if;

  return query
  select w.data, w.updated_at
  from public.wardrobe_sync w
  where w.sync_key = trim(p_sync_key)
  limit 1;
end;
$$;

-- 3. RPC: 옷장 데이터 저장/업데이트
create or replace function public.upsert_wardrobe(p_sync_key text, p_data jsonb)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
begin
  if p_sync_key is null or char_length(trim(p_sync_key)) < 8 then
    raise exception 'sync_key must be at least 8 characters';
  end if;

  insert into public.wardrobe_sync (sync_key, data, updated_at)
  values (trim(p_sync_key), p_data, v_now)
  on conflict (sync_key)
  do update set
    data = excluded.data,
    updated_at = v_now;

  return v_now;
end;
$$;

grant execute on function public.get_wardrobe(text) to anon, authenticated;
grant execute on function public.upsert_wardrobe(text, jsonb) to anon, authenticated;

-- 4. 옷 실물 사진 저장용 Storage 버킷 생성 (무료 1GB, 파일당 최대 2MB)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'wardrobe-photos',
  'wardrobe-photos',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = true,
  file_size_limit = 2097152,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- Storage 정책: wardrobe-photos 버킷 읽기/업로드/덮어쓰기 허용 (8자 이상 sync_key 폴더 하위)
drop policy if exists "wardrobe_photos_public_read" on storage.objects;
create policy "wardrobe_photos_public_read"
  on storage.objects for select
  using (bucket_id = 'wardrobe-photos');

drop policy if exists "wardrobe_photos_upload" on storage.objects;
create policy "wardrobe_photos_upload"
  on storage.objects for insert
  to anon, authenticated
  with check (
    bucket_id = 'wardrobe-photos'
    and char_length(split_part(name, '/', 1)) >= 8
  );

drop policy if exists "wardrobe_photos_update" on storage.objects;
create policy "wardrobe_photos_update"
  on storage.objects for update
  to anon, authenticated
  using (
    bucket_id = 'wardrobe-photos'
    and char_length(split_part(name, '/', 1)) >= 8
  );
