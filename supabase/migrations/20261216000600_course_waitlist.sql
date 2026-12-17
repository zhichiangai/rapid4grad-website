create table public.course_waitlist(
 student uuid primary key references public.profiles(id) on delete cascade,
 created_at timestamptz not null default now()
);
alter table public.course_waitlist enable row level security;
revoke all on public.course_waitlist from public,anon,authenticated;
grant select,insert,delete on public.course_waitlist to authenticated;
create policy own_course_waitlist on public.course_waitlist for all to authenticated using(auth.uid()=student) with check(auth.uid()=student);
