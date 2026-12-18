create function public.course_learning_rollup(p_since timestamptz)
returns table(lesson_id uuid, learners bigint, finished bigint, starts bigint, completed bigint,
  avg_seconds numeric, r50 bigint, r80 bigint, r95 bigint, feedback bigint)
language sql stable security invoker set search_path = '' as $$
  with plays as (
    select lesson_id, count(distinct user_id) learners,
      count(distinct user_id) filter(where completed_at is not null) finished,
      count(*) starts, count(completed_at) completed,
      round(avg(watch_time_seconds)::numeric) avg_seconds,
      count(distinct user_id) filter(where duration_seconds > 0 and max_position_seconds >= duration_seconds * 0.50) r50,
      count(distinct user_id) filter(where duration_seconds > 0 and max_position_seconds >= duration_seconds * 0.80) r80,
      count(distinct user_id) filter(where duration_seconds > 0 and max_position_seconds >= duration_seconds * 0.95) r95
    from public.course_view_sessions
    where p_since is null or created_at >= p_since
    group by lesson_id
  ), signals as (
    select lesson_id, count(*) feedback from public.course_questions
    where kind in ('question','unclear') and (p_since is null or created_at >= p_since)
    group by lesson_id
  )
  select lesson_id, learners, finished, starts, completed, avg_seconds, r50,r80,r95,feedback
  from plays full join signals using (lesson_id)
$$;
revoke all on function public.course_learning_rollup(timestamptz) from public,anon,authenticated;
grant execute on function public.course_learning_rollup(timestamptz) to service_role;
