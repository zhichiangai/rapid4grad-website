-- Student-owned research workspace. Only the checked RPC can write these rows.
create table public.study_preferences (
 owner uuid primary key references auth.users on delete cascade,
 degree text not null, stage text not null, needs text[] not null default '{}',
 field text, target_month date, meeting_frequency text, school text, topic text,
 graduated boolean not null default false, reminders boolean not null default false,
 check (not graduated or not reminders)
);
create table public.study_projects (
 id uuid primary key default gen_random_uuid(), owner uuid not null references auth.users on delete cascade,
 title text not null check (length(trim(title)) between 1 and 120), goal text not null default '',
 color text not null default 'cyan', icon text not null default '◈',
 archived boolean not null default false, created_at timestamptz default now(),
 unique(id,owner)
);
create index study_project_owner on public.study_projects(owner,archived);
create table public.study_entries (
 id uuid primary key default gen_random_uuid(), owner uuid not null, project uuid not null,
 foreign key(project,owner) references public.study_projects(id,owner) on delete cascade,
 kind text not null check(kind in ('task','milestone','reference','note','chapter','paper')),
 title text not null check(length(trim(title)) between 1 and 240),
 details text not null default '', due date, url text check(url ~ '^https?://'),
 state text not null default 'todo', journal text, manuscript text, submitted date,
 history jsonb not null default '[]', created_at timestamptz default now(),
 check (case when kind='paper' then state in ('Draft','Submitted','With Editor','Under Review','Minor Revision','Major Revision','Rejected','Accepted','Published')
 else state in ('todo','doing','done') end)
);
create index study_entries_owner on public.study_entries(owner,project);
alter table public.meetings add column study_project uuid;
alter table public.meetings add constraint meeting_study_owner foreign key(study_project,student_user_id)
 references public.study_projects(id,owner);
alter table public.study_preferences enable row level security;
alter table public.study_projects enable row level security;
alter table public.study_entries enable row level security;
revoke all on public.study_projects,public.study_entries,public.study_preferences from public,anon,authenticated;

create function public.study_workspace(op text default 'read', item jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); cap int; k uuid:=(item->>'id')::uuid; pid uuid:=(item->>'project')::uuid;
 entry public.study_entries; old_project public.study_projects; archived_next boolean;
begin
 if not exists(select 1 from public.profiles where id=u and role='student' and account_status='active')
 then raise exception 'student_required'; end if;
 if pg_column_size(item)>100000 or jsonb_typeof(item)<>'object' then raise exception 'invalid_input'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,1216));
 cap:=case when app_private.has_active_course_full(u) then 10 else 1 end;
 if op='preferences' then
  if nullif(trim(item->>'degree'),'') is null or nullif(trim(item->>'stage'),'') is null then raise exception 'missing_profile'; end if;
  insert into public.study_preferences(owner,degree,stage,needs,field,target_month,meeting_frequency,school,topic)
  values(u,item->>'degree',item->>'stage',array(select jsonb_array_elements_text(item->'needs')),
   item->>'field',nullif(item->>'target_month','')::date,item->>'meeting_frequency',item->>'school',item->>'topic')
  on conflict(owner) do update set degree=excluded.degree,stage=excluded.stage,needs=excluded.needs,
    field=excluded.field,target_month=excluded.target_month,meeting_frequency=excluded.meeting_frequency,
    school=excluded.school,topic=excluded.topic;
 elsif op='notifications' then
  update public.study_preferences set graduated=(item->>'graduated')::boolean,
   reminders=not (item->>'graduated')::boolean and (item->>'reminders')::boolean where owner=u;
  if not found then raise exception 'missing_profile'; end if;
 elsif op='project' then
  if k is not null then
    select * into strict old_project from public.study_projects where id=k and owner=u;
  end if;
  archived_next:=coalesce((item->>'archived')::boolean,old_project.archived,false);
  if not archived_next and (k is null or old_project.archived)
   and (select count(*) from public.study_projects where owner=u and not archived)>=cap
   then raise exception 'project_limit'; end if;
  if k is null then
   insert into public.study_projects(owner,title,goal,color,icon)
    values(u,item->>'title',coalesce(item->>'goal',''),coalesce(item->>'color','cyan'),coalesce(item->>'icon','◈'));
  else
   update public.study_projects set title=coalesce(item->>'title',title),goal=coalesce(item->>'goal',goal),
    color=coalesce(item->>'color',color),icon=coalesce(item->>'icon',icon),archived=archived_next
    where owner=u and id=k;
  end if;
 elsif op='delete_project' then
  update public.meetings set study_project=null where student_user_id=u and study_project=k;
  delete from public.study_projects where owner=u and id=k;
 elsif op in ('entry','delete_entry','meeting') then
  if not exists(select 1 from public.study_projects where owner=u and id=pid and not archived)
   then raise exception 'active_project_required'; end if;
  if op='meeting' then
   if k is null then
    insert into public.meetings(student_user_id,created_by,meeting_at,status,summary,study_project)
     values(u,u,(item->>'meeting_at')::timestamptz,'scheduled',nullif(item->>'summary',''),pid);
   else
    update public.meetings set study_project=pid where id=k and student_user_id=u and lab_id is null;
    if not found then raise exception 'private_meeting_required'; end if;
   end if;
  elsif op='delete_entry' then
   delete from public.study_entries where owner=u and id=k and project=pid;
  elsif k is null then
   insert into public.study_entries(owner,project,kind,title,details,due,url,state,journal,manuscript,submitted)
    values(u,pid,item->>'kind',item->>'title',coalesce(item->>'details',''),nullif(item->>'due','')::date,
    nullif(item->>'url',''),coalesce(item->>'state','todo'),item->>'journal',item->>'manuscript',nullif(item->>'submitted','')::date);
  else
   select * into strict entry from public.study_entries where id=k and owner=u and project=pid;
   update public.study_entries set
    history=case when kind='paper' then history||jsonb_build_array(jsonb_build_object('at',now(),'state',state,
      'details',details,'journal',journal,'submitted',submitted,'manuscript',manuscript,'due',due,'url',url)) else history end,
    title=coalesce(item->>'title',title),details=coalesce(item->>'details',details),
    state=coalesce(item->>'state',state),journal=coalesce(item->>'journal',journal),
    manuscript=coalesce(item->>'manuscript',manuscript),url=nullif(coalesce(item->>'url',url),''),
    due=case when item?'due' then nullif(item->>'due','')::date else due end,
    submitted=case when item?'submitted' then nullif(item->>'submitted','')::date else submitted end
    where id=k and owner=u;
  end if;
 elsif op is distinct from 'read' then raise exception 'unknown_operation';
 end if;
 return jsonb_build_object('limit',cap,
  'preferences',(select to_jsonb(p)-'owner' from public.study_preferences p where owner=u),
  'projects',coalesce((select jsonb_agg(to_jsonb(p)-'owner' order by created_at) from public.study_projects p where owner=u),'[]'),
  'entries',coalesce((select jsonb_agg(to_jsonb(e)-'owner' order by created_at desc) from public.study_entries e where owner=u),'[]'),
  'meetings',coalesce((select jsonb_agg(jsonb_build_object('id',id,'project',study_project,'meeting_at',meeting_at,'summary',summary,'status',status)
   order by meeting_at desc) from public.meetings where student_user_id=u and lab_id is null),'[]'),
  'actions',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'due',a.due_date,'state',a.status,'project',m.study_project)
    order by a.due_date) from public.meeting_actions a join public.meetings m on m.id=a.meeting_id
    where a.student_user_id=u and a.owner_user_id=u and m.student_user_id=u and m.lab_id is null and a.status in ('todo','doing')),'[]'));
end $$;
revoke all on function public.study_workspace(text,jsonb) from public,anon;
grant execute on function public.study_workspace(text,jsonb) to authenticated;
