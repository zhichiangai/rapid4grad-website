import { createHash } from "node:crypto";
import {
  createEcpayCheckMacValue,
  verifyEcpayCheckMacValue,
} from "../../subscriptions/ecpay-signature";
import type { PaymentProvider } from "../types";

function sandbox() {
  const {
    ECPAY_STAGE_MERCHANT_ID: merchant,
    ECPAY_STAGE_HASH_KEY: key,
    ECPAY_STAGE_HASH_IV: iv,
    COURSE_STAGE_ORIGIN: origin,
  } = process.env;
  if (
    !merchant ||
    !key ||
    !iv ||
    !origin ||
    new URL(origin).origin !== origin ||
    !origin.startsWith("https://") ||
    process.env.ECPAY_ENVIRONMENT !== "stage" ||
    process.env.COURSE_CHECKOUT_MODE !== "sandbox" ||
    process.env.PAYMENT_PROVIDER !== "ecpay" ||
    process.env.NODE_ENV === "production"
  )
    throw new Error("Course sandbox disabled");
  return { merchant, key, iv, origin };
}

export const ecpayProvider: PaymentProvider = {
  name: "ecpay",
  async createCheckout({ order }) {
    const { merchant, key, iv, origin } = sandbox();
    if (
      order.currency.toUpperCase() !== "TWD" ||
      !Number.isSafeInteger(order.amount) ||
      order.amount <= 0
    )
      throw new Error("Invalid test price");
    const providerOrderId =
      "R" + createHash("sha256").update(order.id).digest("hex").slice(0, 19);
    const taipei = new Date(Date.now() + 8 * 3600000)
      .toISOString()
      .slice(0, 19)
      .replaceAll("-", "/")
      .replace("T", " ");
    const fields = {
      MerchantID: merchant,
      MerchantTradeNo: providerOrderId,
      MerchantTradeDate: taipei,
      PaymentType: "aio",
      TotalAmount: String(order.amount),
      TradeDesc: "RAPID Test",
      ItemName: "RAPID V2 Test",
      ChoosePayment: "Credit",
      EncryptType: "1",
      ReturnURL: origin + "/api/payments/webhook/ecpay",
      ClientBackURL: origin + "/course",
    };
    return {
      mode: "form_post",
      providerOrderId,
      actionUrl: "https://payment-stage.ecpay.com.tw/Cashier/AioCheckOut/V5",
      fields: {
        ...fields,
        CheckMacValue: createEcpayCheckMacValue(fields, key, iv),
      },
    };
  },
  async verifyWebhook({ rawBody }) {
    const { merchant, key, iv } = sandbox();
    const params = new URLSearchParams(rawBody);
    const fields = Object.fromEntries(params);
    const { MerchantTradeNo, TradeNo, TradeAmt, RtnCode } = fields;
    if (
      params.size !== Object.keys(fields).length ||
      fields.MerchantID !== merchant ||
      !verifyEcpayCheckMacValue(fields, key, iv) ||
      fields.SimulatePaid !== "0" ||
      !/^R[a-f0-9]{19}$/.test(MerchantTradeNo ?? "") ||
      !/^[0-9A-Za-z]{8,32}$/.test(TradeNo ?? "") ||
      !/^[1-9][0-9]{0,8}$/.test(TradeAmt ?? "") ||
      !/^\d+$/.test(RtnCode ?? "")
    )
      throw new Error("Invalid course notification");
    const outcome = RtnCode === "1" ? "completed" : "failed";
    return {
      eventId: [MerchantTradeNo, TradeNo, outcome].join(":"),
      eventType: "course." + outcome,
      providerOrderId: MerchantTradeNo,
      providerPaymentId: TradeNo,
      outcome,
      amount: Number(TradeAmt),
      currency: "TWD",
      rawPayload: { MerchantTradeNo, TradeNo, TradeAmt, RtnCode },
    };
  },
};
