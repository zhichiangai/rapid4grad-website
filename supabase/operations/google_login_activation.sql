-- Append atomically to google_login migration BEFORE enabling dashboard hooks.
-- No hook is active until the two saved Dashboard selections are verified.
do $checks$
declare
  qa uuid;
  u record;
  permitted boolean;
  method text;
  refresh boolean;
  result jsonb;
begin
  select a.id into strict qa from auth.users a join public.profiles p on p.id=a.id
    where a.email='student-test@rapid4grad.com' and a.email_confirmed_at is not null
      and p.role='student' and p.account_status='active';
  insert into rapid_auth.password_testers(user_id,approved_email)
    values(qa,'student-test@rapid4grad.com');
  if (select count(*) from rapid_auth.password_testers) <> 1
    or public.rapid_test_login_id('student-test@rapid4grad.com') is distinct from qa
    or not has_function_privilege('supabase_auth_admin','public.rapid_login_policy(jsonb)','execute')
    or not has_function_privilege('supabase_auth_admin','public.rapid_google_signup(jsonb)','execute')
    or not has_function_privilege('supabase_auth_admin','public.rapid_test_login_id(text)','execute')
    or has_function_privilege('authenticated','public.rapid_test_login_id(text)','execute')
    then raise exception 'Login permission preflight failed'; end if;
  if public.rapid_google_signup('{"user":{"app_metadata":{"provider":"google"}}}') <> '{}'::jsonb
    or not (public.rapid_google_signup('{"user":{"app_metadata":{"provider":"email"}}}') ? 'error')
    then raise exception 'Signup gate preflight failed'; end if;
  for u in select a.id,a.email,a.raw_app_meta_data as meta,p.role from auth.users a join public.profiles p on p.id=a.id loop
    foreach method in array array['password','oauth','otp','recovery'] loop
      foreach refresh in array array[true,false] loop
        result := public.rapid_login_policy(jsonb_build_object('user_id',u.id,
          'authentication_method',case when refresh then 'token_refresh' else method end,
          'claims',jsonb_build_object('email',u.email,'app_metadata',u.meta,
            'amr',jsonb_build_array(jsonb_build_object('method',method)))));
        permitted := (method='password' and u.id=qa) or
          (method='oauth' and (u.role='admin' or coalesce(u.meta->>'provider'='google',false)));
        if (result ? 'claims') is distinct from permitted then
          raise exception 'Login policy failed for role % and method %',u.role,method;
        end if;
      end loop;
    end loop;
  end loop;
end;
$checks$;
