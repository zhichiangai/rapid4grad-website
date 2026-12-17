import test from "node:test";
import assert from "node:assert/strict";
import { isolatedDatabase } from "./isolated-db";
import { ecpayProvider } from "../lib/payments/providers/ecpay";
import { createEcpayCheckMacValue } from "../lib/subscriptions/ecpay-signature";
import type { CreateCheckoutInput } from "../lib/payments/types";

test("stage only: signed course checkout, amount, replay and permanent access", async () => {
  const db = await isolatedDatabase();
  try {
    Object.assign(process.env, {
      ECPAY_STAGE_MERCHANT_ID: "test",
      ECPAY_STAGE_HASH_KEY: "fake",
      ECPAY_STAGE_HASH_IV: "fakeiv",
      COURSE_STAGE_ORIGIN: "https://sandbox.invalid",
      ECPAY_ENVIRONMENT: "stage",
      COURSE_CHECKOUT_MODE: "sandbox",
      PAYMENT_PROVIDER: "ecpay",
    });
    const uid = crypto.randomUUID();
    await db.exec(`
  insert into auth.users(id,email) values ('${uid}','fixture@example.invalid');
  update products set metadata=metadata||'{"audit_credits":3}'::jsonb,is_active=true where slug='student-course-full';
  update product_prices set is_active=false where provider='ecpay';
  insert into product_prices(product_id,amount,provider,interval,is_active)
   select id,10,'ecpay','one_time',true from products where slug='student-course-full';`);
    const checkout = async () =>
      (
        await db.query<{ order_id: string; amount: number }>(
          "select * from create_student_course_checkout_order($1,'ecpay',$2)",
          [uid, crypto.randomUUID()],
        )
      ).rows[0];
    const row = await checkout(),
      id = row.order_id;
    assert.equal(row.amount, 10);
    assert.equal((await checkout()).order_id, id);
    const input = {
      order: { id, currency: "TWD", amount: 10 },
    } as CreateCheckoutInput;
    const c = await ecpayProvider.createCheckout(input);
    assert.ok(
      c.mode === "form_post" &&
        c.actionUrl.startsWith("https://payment-stage.ecpay.com.tw/"),
    );
    const verify = (sim: string, alter = false) => {
      const f = {
        MerchantID: "test",
        TradeNo: "1234567890",
        MerchantTradeNo: c.providerOrderId,
        TradeAmt: "10",
        RtnCode: "1",
        SimulatePaid: sim,
      };
      const mac = createEcpayCheckMacValue(f, "fake", "fakeiv");
      return ecpayProvider.verifyWebhook({
        headers: new Headers(),
        rawBody: new URLSearchParams({
          ...f,
          TradeAmt: alter ? "11" : "10",
          CheckMacValue: mac,
        }).toString(),
      });
    };
    await assert.rejects(verify("1"));
    await assert.rejects(verify("0", true));
    const v = await verify("0");
    await db.query(
      "update orders set provider_order_id=$1,status='processing' where id=$2",
      [c.providerOrderId, id],
    );
    const pay = (amount: number) =>
      db.query<{ result: { duplicate: boolean } }>(
        "select public.process_one_time_payment_event('ecpay',$1,$2,$3,$4,$5,$6,'TWD',now(),'{}') result",
        [
          v.eventId,
          v.eventType,
          v.providerOrderId,
          v.providerPaymentId,
          v.outcome,
          amount,
        ],
      );
    await assert.rejects(pay(11), /payment_amount_mismatch/);
    assert.equal((await pay(10)).rows[0].result.duplicate, false);
    assert.equal((await pay(10)).rows[0].result.duplicate, true);
    assert.deepEqual(
      (
        await db.query(
          "select available,ends_at from student_audit_wallets w join entitlements e on e.id=w.entitlement_id",
        )
      ).rows,
      [{ available: 3, ends_at: null }],
    );
    await assert.rejects(checkout(), /course_already_owned/);
    const audit = async (action: string, payload: object) =>
      (
        await db.query<{ result: { jobId: string; created: boolean } }>(
          "select personal_audit($1,$2) result",
          [action, JSON.stringify(payload)],
        )
      ).rows[0].result;
    const reserve = (key = crypto.randomUUID(), userId = uid) =>
      audit("reserve", {
        userId,
        idempotencyKey: key,
        provider: "openai",
        auditType: "full_review",
        model: "fixture",
        inputPrompt: "test",
      });
    const key = crypto.randomUUID();
    await assert.rejects(reserve(key, crypto.randomUUID()));
    const first = await reserve(key);
    assert.deepEqual(await reserve(key), {
      jobId: first.jobId,
      created: false,
    });
    const second = await reserve();
    const third = await reserve();
    await assert.rejects(reserve(), /personal_limit/);
    const finished = {
      jobId: first.jobId,
      summary: "done",
      markdown: "test",
      riskLevel: "low",
      issueTags: [],
      inputTokens: 1,
      outputTokens: 1,
      costEstimateCents: 1,
    };
    await audit("settle", finished);
    await audit("settle", finished);
    await audit("refund", { jobId: first.jobId });
    await audit("refund", { jobId: second.jobId, code: "aborted" });
    await audit("refund", { jobId: second.jobId, code: "aborted" });
    await assert.rejects(
      audit("settle", { ...finished, jobId: second.jobId }),
      /expired/,
    );
    await db.query(
      "update ai_audit_jobs set quota_reserved_at=now()-interval '4 minutes' where id=$1",
      [third.jobId],
    );
    await db.exec(
      "set request.jwt.claim.sub = '" + uid + "';set role authenticated;",
    );
    assert.deepEqual(
      (await db.query("select personal_audit_balance() as balance")).rows,
      [{ balance: 2 }],
    );
    await assert.rejects(reserve(), /permission denied/);
    await db.exec("reset role");
    await reserve();
    assert.deepEqual(
      (await db.query("select count(*) as cnt from ai_audit_results")).rows,
      [{ cnt: 1 }],
    );
    process.env.ECPAY_ENVIRONMENT = "production";
    await assert.rejects(ecpayProvider.createCheckout(input));
  } finally {
    await db.close();
  }
});
