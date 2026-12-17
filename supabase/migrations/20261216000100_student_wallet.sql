-- No default price or credit allocation. Only a configured purchase grants credits.
create table public.student_audit_wallets (
 entitlement_id uuid primary key references public.entitlements(id),
 user_id uuid not null references auth.users(id),
 allowance integer check (allowance >= 0),
 available integer check (available between 0 and allowance),
 check ((allowance is null) = (available is null))
);
alter table public.student_audit_wallets enable row level security;
revoke all on public.student_audit_wallets from public, anon, authenticated;
grant select on public.student_audit_wallets to authenticated,service_role;
create policy own_balance on public.student_audit_wallets for select to authenticated using (user_id=auth.uid());

create function app_private.issue_course_wallet() returns trigger
language plpgsql security definer set search_path='' as $$
declare credits integer;
begin
 if new.entitlement_type='course_full' and new.status='active' and new.source_order_id is not null then
   select (metadata->>'audit_credits')::integer into credits from public.products where id=new.product_id;
   insert into public.student_audit_wallets values(new.id,new.user_id,credits,credits)
    on conflict (entitlement_id) do nothing;
 end if;
 return new;
end $$;
create trigger issue_course_wallet after insert or update of status on public.entitlements
for each row execute function app_private.issue_course_wallet();
