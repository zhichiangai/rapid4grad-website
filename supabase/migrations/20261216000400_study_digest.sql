-- Taipei daily digest. Return counts only, never send thesis or meeting text.
create function public.study_digest(recipient uuid default null) returns table(
 student uuid, address text, local_day date, meeting_count bigint, task_count bigint, paper_count bigint
) language sql stable security definer set search_path='' as $$
 with candidates as (
  select p.owner, a.email::text as email,(now() at time zone 'Asia/Taipei')::date as day
  from public.study_preferences p join public.profiles f on f.id=p.owner
  join auth.users a on a.id=p.owner
  where p.reminders and not p.graduated and f.role='student' and f.account_status='active'
    and a.email is not null and a.email_confirmed_at is not null and (recipient is null or p.owner=recipient)
 ), counts as (
 select c.owner,c.email,c.day,
  (select count(*) from public.meetings m left join public.study_projects p on p.id=m.study_project
   where m.student_user_id=c.owner and m.lab_id is null and m.status='scheduled' and not coalesce(p.archived,false)
    and (m.meeting_at at time zone 'Asia/Taipei')::date=c.day+1) as meetings,
  (select count(*) from public.study_entries e join public.study_projects p on p.id=e.project
    where e.owner=c.owner and not p.archived and e.kind in ('task','milestone','chapter') and e.state!='done'
    and e.due=c.day+1)
  +(select count(*) from public.meeting_actions a join public.meetings m on m.id=a.meeting_id
    left join public.study_projects p on p.id=m.study_project
    where a.student_user_id=c.owner and a.owner_user_id=c.owner and m.lab_id is null and not coalesce(p.archived,false)
    and a.status in ('todo','doing') and a.due_date=c.day+1) as tasks,
  (select count(*) from public.study_entries e join public.study_projects p on p.id=e.project
    where e.owner=c.owner and not p.archived and e.kind='paper' and e.state not in ('Accepted','Published','Rejected')
    and e.due=c.day+1) as papers
 from candidates c)
 select * from counts where meetings+tasks+papers>0
$$;
revoke all on function public.study_digest(uuid) from public,anon,authenticated;
grant execute on function public.study_digest(uuid) to service_role;
