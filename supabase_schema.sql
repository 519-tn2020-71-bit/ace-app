-- ================================================
--  오늘의 우리조 에이스는? — Supabase Schema
--  Supabase 대시보드 > SQL Editor에서 실행하세요
-- ================================================

-- 설정
create table if not exists settings (
  id    uuid primary key default gen_random_uuid(),
  key   text unique not null,
  value text default ''
);

-- 학생 명단
create table if not exists students (
  id         uuid primary key default gen_random_uuid(),
  class_name text not null,
  grade      text not null,
  class_num  text not null,
  number     text not null,
  name       text not null,
  student_id text not null,
  created_at timestamptz default now(),
  unique(class_name, student_id)
);

-- 날짜별 조편성
create table if not exists group_assignments (
  id           uuid primary key default gen_random_uuid(),
  eval_date    date not null,
  class_name   text not null,
  student_id   text not null,
  student_name text not null,
  group_num    text not null,
  registered_at timestamptz default now(),
  unique(eval_date, class_name, student_id)
);

-- 동료평가 (역량별 1행)
create table if not exists peer_evaluations (
  id             uuid primary key default gen_random_uuid(),
  submitted_at   timestamptz default now(),
  eval_date      date not null,
  class_name     text not null,
  evaluator_id   text not null,
  evaluator_name text not null,
  group_num      text not null,
  comp_id        text not null,
  comp_name      text not null,
  selected_names text[] default '{}',
  reason         text default ''
);

-- 자기평가
create table if not exists self_evaluations (
  id           uuid primary key default gen_random_uuid(),
  submitted_at timestamptz default now(),
  eval_date    date not null,
  class_name   text not null,
  student_id   text not null,
  student_name text not null,
  group_num    text not null,
  c1_score     int default 0,
  c1_reason    text default '',
  c2_score     int default 0,
  c2_reason    text default '',
  c3_score     int default 0,
  c3_reason    text default '',
  c4_score     int default 0,
  c4_reason    text default ''
);

-- 기본 설정값
insert into settings (key, value) values
  ('교사비밀번호', 'teacher123'),
  ('API키', ''),
  ('API종류', 'gemini'),
  ('API모델', ''),
  ('API키설정', ''),
  ('앱제목', '오늘의 우리조 에이스는?')
on conflict (key) do nothing;

-- ── RLS 활성화 ─────────────────────────────────────
alter table settings         enable row level security;
alter table students         enable row level security;
alter table group_assignments enable row level security;
alter table peer_evaluations enable row level security;
alter table self_evaluations  enable row level security;

-- settings: API키 값은 anon이 조회할 수 없음 (서버 전용)
--   읽기: API키 행 제외하고 모두 허용
--   쓰기: 모두 허용 (API키 저장은 Edge Function이 비밀번호 검증 후 처리)
create policy "anon_read_settings"  on settings for select to anon using (key != 'API키');
create policy "anon_write_settings" on settings for insert to anon with check (true);
create policy "anon_update_settings" on settings for update to anon using (true) with check (true);
create policy "anon_delete_settings" on settings for delete to anon using (key != 'API키');

-- 나머지 테이블: anon 전체 허용
create policy "anon_all" on students         for all to anon using (true) with check (true);
create policy "anon_all" on group_assignments for all to anon using (true) with check (true);
create policy "anon_all" on peer_evaluations for all to anon using (true) with check (true);
create policy "anon_all" on self_evaluations  for all to anon using (true) with check (true);

-- ── 인덱스 ─────────────────────────────────────
create index if not exists idx_students_class          on students(class_name);
create index if not exists idx_group_date_class        on group_assignments(eval_date, class_name);
create index if not exists idx_peer_date_class         on peer_evaluations(eval_date, class_name);
create index if not exists idx_peer_evaluator          on peer_evaluations(evaluator_id);
create index if not exists idx_self_date_class         on self_evaluations(eval_date, class_name);
create index if not exists idx_self_student            on self_evaluations(student_id);
