/* Kept separate from store.ts so the database setup script (plain Node) can import it. */
/** SQL that creates the table. Run by scripts/db-setup.ts (safe to run more than once). */
export const FORM_CHECK_TABLE_SQL = `
create table if not exists form_check (
  id text primary key default gen_random_uuid()::text,
  "userId" text not null references "user"(id) on delete cascade,
  "createdAt" timestamptz not null default now(),
  day date not null,
  status text not null check (status in ('pending','done','error','error_billed')),
  "throwType" text not null check ("throwType" in ('backhand','forehand','hammer')),
  hand text not null check (hand in ('right','left')),
  "frameCount" int not null,
  feedback jsonb,
  model text,
  "inputTokens" int,
  "outputTokens" int,
  error text
);
alter table form_check add column if not exists shot text check (shot in ('unsure','flat','outside-in','inside-out','high-release','low-release'));
create index if not exists form_check_user_created on form_check ("userId", "createdAt" desc);
create index if not exists form_check_day on form_check (day);
`;
