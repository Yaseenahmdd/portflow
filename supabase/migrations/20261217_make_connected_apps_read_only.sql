-- Apps connected through Supabase's OAuth server (ChatGPT, Claude) receive a
-- token that otherwise has the user's full access. Those tokens carry a
-- client_id claim; the app's own sign-in doesn't. These restrictive policies
-- are combined with the existing "own rows" ones, so connected apps can read
-- the user's rows but never write them.

do $$
declare
  target text;
begin
  foreach target in array array['holdings', 'portfolio_snapshots', 'transactions'] loop
    execute format('drop policy if exists %I on public.%I', target || '_insert_not_connected_app', target);
    execute format('drop policy if exists %I on public.%I', target || '_update_not_connected_app', target);
    execute format('drop policy if exists %I on public.%I', target || '_delete_not_connected_app', target);

    execute format(
      'create policy %I on public.%I as restrictive for insert with check ((select auth.jwt() ->> ''client_id'') is null)',
      target || '_insert_not_connected_app', target
    );
    execute format(
      'create policy %I on public.%I as restrictive for update using ((select auth.jwt() ->> ''client_id'') is null) with check ((select auth.jwt() ->> ''client_id'') is null)',
      target || '_update_not_connected_app', target
    );
    execute format(
      'create policy %I on public.%I as restrictive for delete using ((select auth.jwt() ->> ''client_id'') is null)',
      target || '_delete_not_connected_app', target
    );
  end loop;
end
$$;
