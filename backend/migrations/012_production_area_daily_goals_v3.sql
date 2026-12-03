-- Additional areas share the daily editor's version, permissions and audit trail.
alter table public.executive_daily_goals_v3
  add column if not exists areas jsonb not null default '{}'::jsonb check (jsonb_typeof(areas) = 'object');
alter table public.executive_daily_goal_history_v3
  add column if not exists areas jsonb not null default '{}'::jsonb check (jsonb_typeof(areas) = 'object');
