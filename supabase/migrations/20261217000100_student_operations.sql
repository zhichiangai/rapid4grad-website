-- Additive rollout. No account, meeting, subscription or course history is deleted.
create table public.research_events (
 id bigint generated always as identity primary key,
 event text not null check(event in ('visit','start','finish','tool','email','signup','copy')),
 scenario smallint check(scenario between 0 and 9),
 created_at timestamptz not null default now(),
 check((event='copy')=(scenario is not null))
);
create index research_events_window on public.research_events(created_at,event);
alter table public.research_events enable row level security;
revoke all on public.research_events from public,anon,authenticated;
grant insert,select on public.research_events to service_role;
grant select on public.meeting_meter,public.course_waitlist,public.student_audit_wallets to service_role;
grant usage on sequence public.research_events_id_seq to service_role;

create function public.operations_summary() returns jsonb language sql stable security invoker
set search_path='' as $$
with bounds as (
 select date_trunc('day',now() at time zone 'Asia/Taipei') at time zone 'Asia/Taipei' as today
), week as (
 select event, scenario from public.research_events,bounds where created_at >= today - interval '6 days'
)
select jsonb_build_object(
 'students',(select count(*) from public.profiles where role='student' and created_at>=today),
 'waitlist',(select count(*) from public.course_waitlist),
 'leads',(select count(*) from public.leads),
 'paid',(select coalesce(sum(amount),0) from public.orders where status='paid' and currency='TWD' and paid_at>=today),
 'failed',(select count(*) from public.orders where status='failed' and created_at>=today),
 'events',(select jsonb_object_agg(event,n) from (select event,count(*) n from week group by event) e),
 'tools',(select jsonb_object_agg(scenario,n) from (select scenario,count(*) n from week where event='copy' group by scenario) t),
 'usage',(select jsonb_object_agg(kind,n) from (select kind,sum(units) n from public.meeting_meter where settled and created_at>=today-interval '6 days' group by kind) u)
) from bounds;
$$;
revoke all on function public.operations_summary() from public,anon,authenticated;
grant execute on function public.operations_summary() to service_role;

-- Restrictive policies also apply when legacy permissive policies exist.
create policy personal_meetings_only on public.meetings as restrictive for all to authenticated
 using (lab_id is null and student_user_id=auth.uid()) with check (lab_id is null and student_user_id=auth.uid());
create policy personal_actions_only on public.meeting_actions as restrictive for all to authenticated
 using (lab_id is null and student_user_id=auth.uid()) with check (lab_id is null and student_user_id=auth.uid());
create policy personal_weekly_only on public.weekly_updates as restrictive for all to authenticated
 using (lab_id is null and student_user_id=auth.uid()) with check (lab_id is null and student_user_id=auth.uid());
do $$
declare t text; r record;
begin
 foreach t in array array['labs','lab_memberships','lab_milestones','lab_resources','lab_usage_credits'] loop
 execute format('create policy retired_workspace on public.%I as restrictive for all to authenticated using(false) with check(false)',t);
 end loop;
 for r in select p.oid::regprocedure as fn from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prokind='f' and p.proname ~ '^(create_lab|join_lab|accept_lab|leave_lab|invite_lab|update_lab|remove_lab|archive_lab|add_lab|create_professor|professor_ai|grant_document_share)' loop
 execute format('revoke execute on function %s from public,anon,authenticated', r.fn);
 end loop;
end $$;
