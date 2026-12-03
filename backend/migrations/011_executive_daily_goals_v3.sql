-- Additive, V3-only settings. No changes to BigZap, V2, or existing goals.
create table if not exists public.executive_daily_goals_v3 (
  tenant_id text not null references public.tenants(id),
  fecha date not null,
  inyeccion integer not null check (inyeccion between 0 and 10000000),
  banda integer not null check (banda between 0 and 10000000),
  version integer not null check (version > 0),
  updated_at timestamptz not null default clock_timestamp(),
  updated_by text not null,
  primary key (tenant_id, fecha)
);
create table if not exists public.executive_daily_goal_history_v3 (
  tenant_id text not null,
  fecha date not null,
  version integer not null,
  inyeccion integer not null,
  banda integer not null,
  updated_by text not null,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (tenant_id, fecha, version)
);
alter table public.executive_daily_goals_v3 enable row level security;
alter table public.executive_daily_goal_history_v3 enable row level security;
revoke all on public.executive_daily_goals_v3, public.executive_daily_goal_history_v3 from public, anon, authenticated;
grant select, insert, update on public.executive_daily_goals_v3 to service_role;
grant select, insert on public.executive_daily_goal_history_v3 to service_role;
