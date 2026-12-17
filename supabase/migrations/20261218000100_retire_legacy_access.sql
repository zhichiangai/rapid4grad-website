-- Archive historical rows in place. Preserve service reads for recovery.
do $$
declare t text; r record;
begin
 foreach t in array array['labs','lab_memberships','lab_milestones','lab_resources','lab_usage_credits','lab_invite_codes','lab_membership_action_logs','subscriptions','subscription_items','professor_subscription_trials','free_usage_quotas','audit_summary_shares'] loop
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 end loop;
 for r in select p.oid::regprocedure as fn from pg_proc p where p.pronamespace='public'::regnamespace and p.prokind='f' and p.proname ~ '(professor_subscription|_lab_|_professor_lab|admin_extend_subscription|admin_compensate_pdf_credits|admin_unlock_free_usage_quota|grant_audit_summary_consent|get_shared_audit_summaries|admin_update_profile_role)' loop
 execute format('revoke execute on function %s from public,anon,authenticated,service_role', r.fn);
 end loop;
end $$;
create policy personal_operations_only on public.ai_operations as restrictive for all to authenticated
 using (lab_id is null and user_id=(select auth.uid())) with check (lab_id is null and user_id=(select auth.uid()));
create policy current_course_only on public.course_lessons as restrictive for select to authenticated
 using (access_level='public_preview' or app_private.has_active_course_full((select auth.uid())));
create index if not exists personal_meeting_schedule on public.meetings(student_user_id,meeting_at desc) where lab_id is null;

-- Existing student WITH CHECK expressions reference labs directly. The
-- restrictive retired_workspace policy denies every row, including owners.
grant select on public.labs, public.lab_memberships to authenticated;
