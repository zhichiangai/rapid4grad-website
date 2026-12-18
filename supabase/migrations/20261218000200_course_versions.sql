alter table public.course_video_versions add column archive_requested_at timestamptz;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('lesson-handouts','lesson-handouts',false,4000000,array['application/pdf']);
create table public.lesson_handouts(
 id uuid primary key,lesson_id uuid not null references public.course_lessons(id),
 title text not null check(length(title) between 1 and 160),
 bytes integer not null check(bytes between 1 and 4000000),
 digest text not null check(digest ~ '^[a-f0-9]{64}$'),
 uploaded_at timestamptz not null default now(),
 unique(lesson_id,digest), unique(lesson_id,id)
);
alter table public.lesson_handouts enable row level security;
revoke all on public.lesson_handouts from public,anon,authenticated;
grant select,insert on public.lesson_handouts to service_role;
alter table public.course_lessons add column handout_id uuid,
 add foreign key(id,handout_id) references public.lesson_handouts(lesson_id,id);
alter table public.course_video_versions add column handout_snapshot uuid,
 add foreign key(lesson_id,handout_snapshot) references public.lesson_handouts(lesson_id,id);
create function public.choose_handout(lid uuid,selected uuid,expected uuid,release uuid)
returns void language plpgsql security invoker set search_path='' as $$
begin
 update public.course_lessons set handout_id=selected where id=lid and handout_id is not distinct from expected and release_key is not distinct from release;
 if not found then raise exception 'stale handout'; end if;
end $$;
revoke all on function public.choose_handout from public,anon,authenticated;
grant execute on function public.choose_handout to service_role;
alter table public.course_lessons add column release_key uuid;
alter table public.course_progress add column release_key uuid, add column resume_choice boolean not null default false;
alter table public.course_video_versions add column material_snapshot text, add column has_snapshot boolean not null default false;
create table public.course_switches (
 id bigint generated always as identity primary key,
 lesson_id uuid not null, version_id uuid not null, actor uuid not null,
 change_kind text, note text, switched_at timestamptz not null default now()
);
alter table public.course_switches enable row level security;
revoke all on public.course_switches from public,anon,authenticated;
create function public.activate_video(lid uuid,vid uuid,expected text,actor uuid,note text,expected_release uuid,expected_pdf uuid,expected_material text,kind text default 'refresh')
returns void language plpgsql security definer set search_path='' as $$
declare l public.course_lessons; v public.course_video_versions;
begin
 if kind is null or kind not in ('minor','refresh','remake') then raise exception 'bad change type'; end if;
 if not exists(select from public.profiles where id=actor and role='admin' and account_status='active') then raise exception 'admin required'; end if;
 select * into strict l from public.course_lessons where id=lid for update;
 if l.video_external_id is distinct from expected
 or l.release_key is distinct from expected_release
 or l.handout_id is distinct from expected_pdf
 or l.material_url is distinct from expected_material then raise exception 'stale'; end if;
 select * into strict v from public.course_video_versions where lesson_id=lid and id=vid and status in ('ready','retired') and video_provider='mux' and playback_id is not null and mux_asset_id is not null for update;
 if v.playback_id=l.video_external_id then raise exception 'already active'; end if;
 update public.course_video_versions set status='retired',retired_at=now(),handout_snapshot=l.handout_id,material_snapshot=l.material_url,has_snapshot=true where lesson_id=lid and playback_id=l.video_external_id and id<>vid;
 update public.course_video_versions set status='ready',archive_requested_at=null,activated_at=now(),retired_at=null where id=vid;
 update public.course_lessons set release_key=gen_random_uuid(),handout_id=case when v.has_snapshot then v.handout_snapshot else l.handout_id end,material_url=case when v.has_snapshot then v.material_snapshot else l.material_url end,video_provider='mux',video_external_id=v.playback_id,video_asset_id=v.mux_asset_id,video_upload_id=v.mux_upload_id,video_status='ready' where id=lid;
 update public.course_progress set resume_choice=case when kind='remake' then false when kind='refresh' then progress_seconds>0 else resume_choice end,
 progress_seconds=case when kind='remake' then 0 else progress_seconds end,
 release_key=(select release_key from public.course_lessons where id=lid) where lesson_id=lid;
 insert into public.course_switches(lesson_id,version_id,actor,change_kind,note) values(lid,vid,actor,kind,left(note,500));
end $$;
revoke all on function public.activate_video from public,anon,authenticated;
grant execute on function public.activate_video to service_role;
alter table public.course_view_sessions add column release_key uuid;
alter table public.course_questions add column release_key uuid;
create function app_private.bind_course_version() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='course_watch_segments' then
 select video_version_id into new.video_version_id from public.course_view_sessions where id=new.session_id and lesson_id=new.lesson_id and user_id=new.user_id;
 if not found then raise exception 'invalid session'; end if;
 else
 perform 1 from public.course_lessons where id=new.lesson_id and release_key is not distinct from new.release_key for share;
 if not found then raise exception 'stale release' using errcode='P4090'; end if;
 select v.id into new.video_version_id from public.course_video_versions v join public.course_lessons l on l.id=v.lesson_id and l.video_external_id=v.playback_id where l.id=new.lesson_id order by v.version_number desc limit 1;
 end if;
 return new;
end $$;
create trigger bind_session before insert on public.course_view_sessions for each row execute function app_private.bind_course_version();
create trigger bind_segment before insert on public.course_watch_segments for each row execute function app_private.bind_course_version();
create trigger bind_question before insert on public.course_questions for each row execute function app_private.bind_course_version();

create function public.order_course(cid uuid,expected uuid[],desired uuid[],prior text[],modules text[]) returns void
language plpgsql security definer set search_path='' as $$
declare ids uuid[]; old_modules text[]; offset_no int;
begin
 perform 1 from public.courses where id=cid for update;
 perform 1 from public.course_lessons where course_id=cid order by id for update;
 select array_agg(id order by sort_order),array_agg(module_key order by sort_order),greatest(max(sort_order),count(*)*10)+1 into ids,old_modules,offset_no from public.course_lessons where course_id=cid;
 if prior is distinct from old_modules or cardinality(modules) is distinct from cardinality(ids)
 or array_lower(modules,1)<>1 or array_lower(desired,1)<>1
 or exists(select 1 from unnest(modules) m where m is null or m not in ('Research','Application','Presentation','Interpersonal','Direction'))
 then raise exception 'stale modules'; end if;
 if ids is null or ids is distinct from expected or desired is null or cardinality(ids)<>cardinality(desired) or not(ids <@ desired) then raise exception 'stale order'; end if;
 update public.course_lessons set sort_order=offset_no+array_position(desired,id) where course_id=cid;
 update public.course_lessons set sort_order=10*array_position(desired,id),module_key=modules[array_position(desired,id)] where course_id=cid;
end $$;
revoke all on function public.order_course from public,anon,authenticated;
grant execute on function public.order_course to service_role;

create function app_private.protect_course_history() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select from public.course_video_versions where lesson_id=old.id)
 or exists(select from public.course_view_sessions where lesson_id=old.id)
 or exists(select from public.course_questions where lesson_id=old.id)
 or exists(select from public.course_progress where lesson_id=old.id)
 then raise exception 'history protected'; end if;
 return old;
end $$;
create trigger preserve_course_records before delete on public.course_lessons for each row execute function app_private.protect_course_history();

grant select on public.course_switches to service_role;
create index switch_history on public.course_switches(lesson_id, switched_at desc);
create function app_private.keep_completion() returns trigger language plpgsql set search_path='' as $$
begin
 if old.status='completed' and new.status='in_progress' then
 new.status:=old.status;
 new.completed_at:=old.completed_at;
 end if;
 return new;
end $$;
create trigger preserve_completion before update on public.course_progress for each row execute function app_private.keep_completion();

create function app_private.reject_stale_playback() returns trigger language plpgsql security definer set search_path='' as $$
declare active uuid;
begin
 select release_key into active from public.course_lessons where id=new.lesson_id for share;
 if active is distinct from new.release_key then raise exception 'stale playback'; end if;
 return new;
end $$;
create trigger guard_playback before insert or update on public.course_progress for each row execute function app_private.reject_stale_playback();

create index version_segments on public.course_watch_segments(lesson_id,video_version_id);
create function public.version_metrics(lid uuid) returns jsonb language sql stable security invoker set search_path='' as $$
with totals as (
 select v.id, count(distinct s.user_id) viewers, count(s.id) plays,
 count(distinct s.user_id) filter(where s.completed_at is not null) finished,
 count(s.id) filter(where s.created_at>=v.activated_at and s.created_at<v.activated_at+interval '30 days') early,
 round(avg(s.watch_time_seconds) filter(where s.created_at>=v.activated_at and s.created_at<v.activated_at+interval '30 days')) seconds
 from public.course_video_versions v left join public.course_view_sessions s on s.video_version_id=v.id and s.lesson_id=lid
 where v.lesson_id=lid group by v.id
), bins as (
 select g.video_version_id id,b,count(distinct user_id) watched,
 count(distinct user_id) filter(where transition_kind='backward_replay' and b=end_seconds/30) replay,
 count(distinct user_id) filter(where transition_kind='forward_skip' and b=end_seconds/30) skipped
 from public.course_watch_segments g
 cross join lateral generate_series(start_seconds/30,least(2880,case when transition_kind='continuous' then (end_seconds-1)/30 else end_seconds/30 end)) b
 where lesson_id=lid and video_version_id is not null and end_seconds>start_seconds
 group by g.video_version_id,b
), heat as (
 select id,jsonb_agg(jsonb_build_array(b,watched,replay,skipped) order by b) blocks from bins group by id
)
select coalesce(jsonb_object_agg(t.id,to_jsonb(t)||jsonb_build_object('bins',coalesce(h.blocks,'[]'::jsonb))),'{}'::jsonb) from totals t left join heat h using(id)
$$;
revoke all on function public.version_metrics from public,anon,authenticated;
grant execute on function public.version_metrics to service_role;


create function public.lesson_storage(lid uuid) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
  'bytes',(select coalesce(sum(bytes),0) from public.lesson_handouts where lesson_id=lid),
  'assets',count(distinct mux_asset_id),
  'unknown',count(*) filter(where mux_asset_id is not null and duration_seconds is null),
  'seconds',coalesce(sum(duration_seconds) filter(where mux_asset_id is not null),0),
  'candidates',count(*) filter(where archive_requested_at is not null and status='retired')
 ) from public.course_video_versions where lesson_id=lid
$$;
revoke all on function public.lesson_storage from public,anon,authenticated;
grant execute on function public.lesson_storage to service_role;

-- Serialize numbering per lesson. Retrying the same ticket returns its original number.
create function public.reserve_course_upload(lid uuid, mux_upload_id text)
returns integer language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 if nullif(trim($2),'') is null then raise exception 'missing upload'; end if;
 perform 1 from public.course_lessons where id=lid and video_provider='mux' for update;
 if not found then raise exception 'lesson unavailable'; end if;
 select v.version_number into n from public.course_video_versions v
 where v.lesson_id=lid and v.mux_upload_id=$2;
 if found then return n; end if;
 select coalesce(max(v.version_number),0)+1 into n from public.course_video_versions v where v.lesson_id=lid;
 insert into public.course_video_versions(lesson_id,version_number,video_provider,mux_upload_id,status)
 values(lid,n,'mux',$2,'processing');
 return n;
end $$;
revoke all on function public.reserve_course_upload from public,anon,authenticated;
grant execute on function public.reserve_course_upload to service_role;

alter table public.course_view_sessions add column last_segment_seq integer not null default 0;
create function public.accumulate_view_segment() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 update public.course_view_sessions
 set watch_time_seconds=watch_time_seconds+(new.end_seconds-new.start_seconds),
     last_position_seconds=case when last_segment_seq<new.sequence_number and completed_at is null
                                then new.end_seconds else last_position_seconds end,
     last_segment_seq=greatest(last_segment_seq,new.sequence_number),
     max_position_seconds=greatest(max_position_seconds,new.end_seconds),
     last_seen_at=now()
 where id=new.session_id and lesson_id=new.lesson_id and user_id=new.user_id;
 if not found then raise exception 'invalid viewing session'; end if;
 return new;
end $$;
revoke all on function public.accumulate_view_segment from public,anon,authenticated;
create trigger accumulate_view_segment after insert on public.course_watch_segments
 for each row execute function public.accumulate_view_segment();

create function public.preserve_view_peak() returns trigger language plpgsql set search_path='' as $$
begin
 new.max_position_seconds=greatest(old.max_position_seconds,new.max_position_seconds);
 return new;
end $$;
revoke all on function public.preserve_view_peak from public,anon,authenticated;
create trigger preserve_view_peak before update of max_position_seconds on public.course_view_sessions
 for each row execute function public.preserve_view_peak();

create function public.mark_course_archive(lid uuid,vid uuid,expected_release uuid,requested boolean)
returns void language plpgsql security invoker set search_path='' as $$
declare active_playback text; previous_id uuid;
begin
 select video_external_id into active_playback from public.course_lessons
 where id=lid and release_key is not distinct from expected_release for update;
 if not found then raise exception 'stale release'; end if;
 select id into previous_id from public.course_video_versions
 where lesson_id=lid and status='retired' order by retired_at desc nulls last,version_number desc limit 1;
 update public.course_video_versions
 set archive_requested_at=case when requested then now() else null end
 where lesson_id=lid and id=vid and status='retired'
 and (not requested or (id is distinct from previous_id and playback_id is distinct from active_playback))
 and (archive_requested_at is null)=requested;
 if not found then raise exception 'protected or stale archive'; end if;
end $$;
revoke all on function public.mark_course_archive from public,anon,authenticated;
grant execute on function public.mark_course_archive to service_role;
