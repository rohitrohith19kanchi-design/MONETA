-- MONETA base schema. Values use integer minor currency units (paise/cents).
create extension if not exists pgcrypto;

create table if not exists public.users_profile (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  currency text not null default 'INR',
  week_start_day smallint not null default 1 check (week_start_day between 0 and 6),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  type text not null default 'checking',
  opening_balance bigint not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('income','expense')),
  color text not null default '#6b8f85',
  icon text not null default '✳',
  monthly_cap bigint not null default 0 check (monthly_cap >= 0),
  created_at timestamptz not null default now(),
  unique(user_id, name, kind)
);
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid references public.accounts(id) on delete set null,
  category_id uuid references public.categories(id) on delete set null,
  amount_cents bigint not null check (amount_cents > 0),
  kind text not null check (kind in ('income','expense')),
  occurred_at date not null default current_date,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.planned_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  amount_cents bigint not null check (amount_cents > 0),
  kind text not null check (kind in ('income','expense')),
  cadence text not null check (cadence in ('weekly','monthly','yearly','once')),
  next_due_date date not null,
  status text not null default 'active' check (status in ('active','paused','completed')),
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists transactions_user_date_idx on public.transactions(user_id, occurred_at desc);
create index if not exists plans_user_due_idx on public.planned_entries(user_id, next_due_date) where status = 'active';

alter table public.users_profile enable row level security;
alter table public.accounts enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.planned_entries enable row level security;

create policy "profile is private" on public.users_profile for all using (id = auth.uid()) with check (id = auth.uid());
create policy "accounts are private" on public.accounts for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "categories are private" on public.categories for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "transactions are private" on public.transactions for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "planned entries are private" on public.planned_entries for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.users_profile (id, email) values (new.id, new.email);
  insert into public.accounts (user_id, name, type) values (new.id, 'Main account', 'checking');
  insert into public.categories (user_id, name, kind, color, icon, monthly_cap) values
    (new.id,'Housing','expense','#6b8f85','⌂',2400000),
    (new.id,'Food & dining','expense','#d49b63','◒',1200000),
    (new.id,'Transport','expense','#6e84b5','↗',600000),
    (new.id,'Everyday','expense','#bd7881','✳',800000),
    (new.id,'Health','expense','#68a58b','♡',500000),
    (new.id,'Income','income','#347c68','↙',0),
    (new.id,'Other','expense','#8e84a8','＋',500000);
  return new;
end;
$$;
drop trigger if exists on_auth_user_created_moneta on auth.users;
create trigger on_auth_user_created_moneta after insert on auth.users for each row execute procedure public.handle_new_user();
