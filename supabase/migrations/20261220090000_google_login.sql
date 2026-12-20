-- Populate only with approved, existing test identities. Never infer access from email domains.
create schema if not exists rapid_auth;
revoke all on schema rapid_auth from public, anon, authenticated;
create table rapid_auth.password_testers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  approved_email text not null unique
);
revoke all on rapid_auth.password_testers from public, anon, authenticated, service_role;

create function public.rapid_test_login_id(login_email text)
returns uuid language sql stable security definer set search_path = '' as $$
  select u.id from auth.users u join rapid_auth.password_testers t on t.user_id=u.id
  join public.profiles p on p.id=u.id
  where t.approved_email=lower(login_email) and lower(u.email)=t.approved_email and p.role='student' and p.account_status='active'
$$;
revoke all on function public.rapid_test_login_id(text) from public, anon, authenticated;
grant execute on function public.rapid_test_login_id(text) to service_role, supabase_auth_admin;

create function public.rapid_google_signup(event jsonb)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select case when event #>> '{user,app_metadata,provider}' = 'google' then '{}'::jsonb
    else '{"error":{"http_code":403,"message":"Google sign-in required"}}'::jsonb end
$$;

create function public.rapid_login_policy(event jsonb)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  method text := event->>'authentication_method';
  claims jsonb := event->'claims';
  amr jsonb := claims->'amr';
begin
  if (method='oauth' or (method='token_refresh' and amr @> '[{"method":"oauth"}]'::jsonb))
    and (claims #>> '{app_metadata,provider}'='google'
         or (claims #> '{app_metadata,providers}') ? 'google') then
    return jsonb_build_object('claims',claims);
  end if;
  if (method='password' or (method='token_refresh' and amr @> '[{"method":"password"}]'::jsonb))
    and public.rapid_test_login_id(claims->>'email') = (event->>'user_id')::uuid then
    return jsonb_build_object('claims',claims);
  end if;
  return '{"error":{"http_code":403,"message":"Google sign-in required"}}'::jsonb;
end;
$$;
grant usage on schema public to supabase_auth_admin;
revoke all on function public.rapid_google_signup(jsonb), public.rapid_login_policy(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.rapid_google_signup(jsonb), public.rapid_login_policy(jsonb) to supabase_auth_admin;
