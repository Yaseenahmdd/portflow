-- Lets apps connected through the OAuth server (ChatGPT, Claude) add
-- transactions and new, empty holdings, and remove the ones they added.
-- Everything else stays as 20261217_make_connected_apps_read_only.sql left it:
-- no edits to existing rows, and no writes at all to portfolio_snapshots.

alter table public.transactions
  add column if not exists added_by_client_id text,
  add column if not exists added_by text;

alter table public.holdings
  add column if not exists added_by_client_id text,
  add column if not exists added_by text;

-- The database fills these in from the sign-in token, so a connected app can't
-- pass its entries off as the user's own.
create or replace function public.stamp_connected_app_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  app_id text := auth.jwt() ->> 'client_id';
begin
  new.added_by_client_id := app_id;
  new.added_by := null;

  if app_id is not null then
    new.added_by := coalesce(
      (select left(nullif(trim(client.client_name), ''), 40)
       from auth.oauth_clients as client
       where client.id::text = app_id),
      'Connected app'
    );
    new.created_at := timezone('utc', now());
    new.updated_at := new.created_at;
  end if;

  return new;
end;
$$;

revoke all on function public.stamp_connected_app_row() from public, anon, authenticated;

drop trigger if exists transactions_stamp_connected_app on public.transactions;
create trigger transactions_stamp_connected_app
before insert on public.transactions
for each row
execute function public.stamp_connected_app_row();

drop trigger if exists holdings_stamp_connected_app on public.holdings;
create trigger holdings_stamp_connected_app
before insert on public.holdings
for each row
execute function public.stamp_connected_app_row();

drop policy if exists "transactions_insert_not_connected_app" on public.transactions;
drop policy if exists "transactions_insert_connected_app" on public.transactions;
create policy "transactions_insert_connected_app"
on public.transactions
as restrictive
for insert
with check (
  (select auth.jwt() ->> 'client_id') is null
  or added_by_client_id = (select auth.jwt() ->> 'client_id')
);

-- Once the user edits an entry it is theirs, so the app can no longer remove it.
drop policy if exists "transactions_delete_not_connected_app" on public.transactions;
drop policy if exists "transactions_delete_connected_app" on public.transactions;
create policy "transactions_delete_connected_app"
on public.transactions
as restrictive
for delete
using (
  (select auth.jwt() ->> 'client_id') is null
  or (
    added_by_client_id = (select auth.jwt() ->> 'client_id')
    and updated_at = created_at
  )
);

-- A connected app can only add an empty holding. Its shares come from the
-- recorded buys, so they can always be traced to a transaction.
drop policy if exists "holdings_insert_not_connected_app" on public.holdings;
drop policy if exists "holdings_insert_connected_app" on public.holdings;
create policy "holdings_insert_connected_app"
on public.holdings
as restrictive
for insert
with check (
  (select auth.jwt() ->> 'client_id') is null
  or (
    added_by_client_id = (select auth.jwt() ->> 'client_id')
    and quantity = 0
    and avg_buy_price = 0
    and purchases is null
  )
);

drop policy if exists "holdings_delete_not_connected_app" on public.holdings;
drop policy if exists "holdings_delete_connected_app" on public.holdings;
create policy "holdings_delete_connected_app"
on public.holdings
as restrictive
for delete
using (
  (select auth.jwt() ->> 'client_id') is null
  or (
    added_by_client_id = (select auth.jwt() ->> 'client_id')
    and updated_at = created_at
    and quantity = 0
  )
);
