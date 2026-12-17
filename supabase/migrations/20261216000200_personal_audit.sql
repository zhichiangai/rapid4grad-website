-- Personal reservations expire after the stream deadline. Only successful settlement
-- decrements the wallet. Legacy lab jobs keep their original foreign keys.
alter table public.ai_audit_jobs
 alter column document_id drop not null,
 alter column lab_id drop not null,
 alter column credit_id drop not null,
 add column wallet_id uuid references public.student_audit_wallets(entitlement_id),
 add constraint audit_funding check (
 (wallet_id is null and lab_id is not null and credit_id is not null and document_id is not null)
 or (wallet_id is not null and lab_id is null and credit_id is null));
create index personal_holds on public.ai_audit_jobs(wallet_id,quota_reserved_at) where credit_state='reserved';
drop policy own_balance on public.student_audit_wallets;
revoke select on public.student_audit_wallets from authenticated;

create function public.personal_audit_balance() returns integer language sql stable security definer set search_path='' as $$
 select w.available - (select count(*)::int from public.ai_audit_jobs j
  where j.wallet_id=w.entitlement_id and j.credit_state='reserved' and j.quota_reserved_at>now()-interval '3 minutes')
 from public.student_audit_wallets w join public.entitlements e on e.id=w.entitlement_id
 join public.profiles p on p.id=w.user_id
 where w.user_id=auth.uid() and p.account_status='active' and p.role='student'
 and e.status='active' and e.starts_at<=now() and (e.ends_at is null or e.ends_at>now()) and e.entitlement_type='course_full'
$$;
revoke all on function public.personal_audit_balance() from public,anon;
grant execute on function public.personal_audit_balance() to authenticated;

create function public.personal_audit(action text, payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 u uuid:=(payload->>'userId')::uuid;
 d uuid:=(payload->>'documentId')::uuid;
 w public.student_audit_wallets;
 j public.ai_audit_jobs;
begin
 if action='reserve' then
  select a.* into strict w from public.student_audit_wallets a
    join public.entitlements e on e.id=a.entitlement_id
    join public.profiles p on p.id=a.user_id
    where a.user_id=u and p.account_status='active' and p.role='student'
    and e.status='active' and e.entitlement_type='course_full' and e.starts_at<=now() and (e.ends_at is null or e.ends_at>now())
    for update of a;
  if d is not null and not exists(select 1 from public.student_documents where id=d and user_id=u and upload_status='ready')
   then raise exception 'invalid_document'; end if;
  update public.ai_audit_jobs set status='failed',credit_state='refunded',quota_refunded_at=now(),error_code='timeout'
    where wallet_id=w.entitlement_id and credit_state='reserved' and quota_reserved_at<=now()-interval '3 minutes';
  select * into j from public.ai_audit_jobs where user_id=u and idempotency_key=(payload->>'idempotencyKey')::uuid;
  if found then return jsonb_build_object('created',false,'jobId',j.id); end if;
  if coalesce(w.available,0)<=(select count(*) from public.ai_audit_jobs where wallet_id=w.entitlement_id and credit_state='reserved')
   then raise exception 'personal_limit'; end if;
  insert into public.ai_audit_jobs(user_id,document_id,wallet_id,audit_type,provider,model,input_prompt,idempotency_key,status)
   values(u,d,w.entitlement_id,(payload->>'auditType')::public.ai_audit_type,(payload->>'provider')::public.ai_audit_provider,
    payload->>'model',payload->>'inputPrompt',(payload->>'idempotencyKey')::uuid,'streaming') returning * into j;
  return jsonb_build_object('created',true,'jobId',j.id);
 end if;
 select * into strict w from public.student_audit_wallets where entitlement_id=(
   select wallet_id from public.ai_audit_jobs where id=(payload->>'jobId')::uuid) for update;
 select * into strict j from public.ai_audit_jobs where id=(payload->>'jobId')::uuid and wallet_id=w.entitlement_id for update;
 if j.credit_state!='reserved' then
  if action='settle' and j.credit_state!='settled' then raise exception 'expired'; end if;
  return '{}'::jsonb;
 end if;
 if action='refund' then
  update public.ai_audit_jobs set status='failed',credit_state='refunded',quota_refunded_at=now(),
    error_code=payload->>'code',error_message=payload->>'message' where id=j.id;
 elsif action='settle' and j.quota_reserved_at>now()-interval '3 minutes' and length(trim(payload->>'markdown'))>0 then
  insert into public.ai_audit_results(job_id,user_id,summary,result_markdown,risk_level,issue_tags,token_input,token_output,cost_estimate_cents)
   values(j.id,j.user_id,payload->>'summary',payload->>'markdown',(payload->>'riskLevel')::public.risk_level,
   array(select jsonb_array_elements_text(payload->'issueTags')),(payload->>'inputTokens')::int,(payload->>'outputTokens')::int,(payload->>'costEstimateCents')::int);
  update public.student_audit_wallets set available=available-1 where entitlement_id=w.entitlement_id;
  update public.ai_audit_jobs set status='completed',credit_state='settled',quota_settled_at=now(),completed_at=now() where id=j.id;
 else raise exception 'invalid_or_expired'; end if;
 return '{}'::jsonb;
end $$;
revoke all on function public.personal_audit(text,jsonb) from public,anon,authenticated;
grant execute on function public.personal_audit(text,jsonb) to service_role;
