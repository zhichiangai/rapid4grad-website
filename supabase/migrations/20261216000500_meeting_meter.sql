CREATE OR REPLACE FUNCTION public.enforce_meeting_intelligence_scope()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.meetings m
    WHERE m.id = NEW.meeting_id
      AND m.student_user_id = NEW.student_user_id
      AND m.created_by = NEW.student_user_id
  ) THEN
    RAISE EXCEPTION 'meeting_intelligence_scope_invalid';
  END IF;
  IF TG_TABLE_NAME = 'meeting_intelligence' THEN
  IF NOT EXISTS (
    SELECT 1 FROM public.meeting_recordings r
    WHERE r.id = NEW.recording_id
      AND r.meeting_id = NEW.meeting_id
      AND r.student_user_id = NEW.student_user_id
  ) THEN
    RAISE EXCEPTION 'meeting_intelligence_recording_scope_invalid';
  END IF;
  END IF;
  RETURN NEW;
END;
$$;


update storage.buckets set file_size_limit=26214400 where id='meeting-audio';
create table public.meeting_meter (
 ticket uuid primary key default gen_random_uuid(), student uuid not null references public.profiles on delete cascade,
 kind text not null check(kind in ('minutes','analysis')), units integer not null check(units>0),
 created_at timestamptz not null default now(), settled boolean not null default false
);
alter table public.meeting_meter enable row level security;
revoke all on public.meeting_meter from public,anon,authenticated;
create index on public.meeting_meter(student,kind,created_at);
create function public.reserve_meeting(u uuid,k text,n integer,free_limit integer,paid_limit integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare cap integer; t uuid;
begin
 if free_limit is null or free_limit<=0 or paid_limit is null or paid_limit<=free_limit then return null; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text||k,0));
 cap:=case when app_private.has_active_course_full(u) then paid_limit else free_limit end;
 if (select coalesce(sum(units),0) from public.meeting_meter where student=u and kind=k
 and created_at >= (date_trunc('month',now() at time zone 'Asia/Taipei') at time zone 'Asia/Taipei')
 and (settled or created_at>now()-interval '15 minutes'))+n>cap then return null; end if;
 insert into public.meeting_meter(student,kind,units) values(u,k,n) returning ticket into t;
 return t;
end $$;
revoke all on function public.reserve_meeting from public,authenticated,anon;
grant execute on function public.reserve_meeting to service_role;
grant select,update,delete on public.meeting_meter to service_role;
create function public.confirm_study_meeting(draft uuid, chosen jsonb) returns void
language plpgsql security invoker set search_path='' as $$
declare d public.meeting_intelligence; m public.meetings;
begin
 select * into strict d from public.meeting_intelligence where id=draft and student_user_id=auth.uid()
 and status='draft' and analysis is not null for update;
 update public.meetings set summary=d.analysis->>'summary',decisions=nullif(array_to_string(array(select jsonb_array_elements_text(d.analysis->'decisions')),E'\n'),''),
 status=case when status='scheduled' then 'completed' else status end
 where id=d.meeting_id and created_by=auth.uid() and student_user_id=auth.uid() returning * into strict m;
 insert into public.meeting_actions(meeting_id,lab_id,student_user_id,title,owner_type,owner_user_id,due_date,status)
 select m.id,m.lab_id,auth.uid(),a->>'title','student',auth.uid(),(a->>'dueDate')::date,'todo'
 from jsonb_array_elements(d.analysis->'suggestedActions') with ordinality as s(a,i)
 where chosen->((i-1)::int)='true'::jsonb;
 update public.meeting_intelligence set status='confirmed',confirmed_at=now() where id=d.id;
 if not found then raise exception 'confirmation failed'; end if;
end $$;
revoke all on function public.confirm_study_meeting from public,anon;
grant execute on function public.confirm_study_meeting to authenticated;
