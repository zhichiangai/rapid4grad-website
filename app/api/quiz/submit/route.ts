import { calculateRiskScore } from "@/lib/quiz/scorer";
import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { createAdminClient } from "@/lib/supabase/server";
import type { QuizOptionValue } from "@/lib/quiz/questions";

type QuizAnswers = Partial<Record<`q${1 | 2 | 3 | 4 | 5 | 6 | 7}`, unknown>>;

interface QuizSubmitPayload {
  leadId?: unknown;
  email?: unknown;
  answers?: QuizAnswers;
  score?: unknown;
  riskLevel?: unknown;
  tags?: unknown;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const QUIZ_VALUES = new Set<QuizOptionValue>(["A", "B", "C", "D"]);

function getResendClient() {
  const apiKey = process.env.RESEND_API_KEY;
  return apiKey ? new Resend(apiKey) : null;
}

function getSiteUrl() {
  return process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function isQuizValue(value: unknown): value is QuizOptionValue {
  return typeof value === "string" && QUIZ_VALUES.has(value as QuizOptionValue);
}

function getLeadDegreeFields(q1: QuizOptionValue) {
  const mapping: Record<
    QuizOptionValue,
    { degree_type: string; current_year: string }
  > = {
    A: {
      degree_type: "master",
      current_year: "master_1",
    },
    B: {
      degree_type: "master",
      current_year: "master_2",
    },
    C: {
      degree_type: "master",
      current_year: "master_3_plus",
    },
    D: {
      degree_type: "phd_or_part_time",
      current_year: "phd_or_part_time",
    },
  };

  return mapping[q1];
}

export async function POST(request: NextRequest) {
  let payload: QuizSubmitPayload;

  try {
    payload = (await request.json()) as QuizSubmitPayload;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400 },
    );
  }

  const leadId = typeof payload.leadId === "string" ? payload.leadId : "";
  const email =
    typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const answers = payload.answers ?? {};
  if (!isUuid(leadId)) {
    return NextResponse.json(
      { error: "Valid leadId is required." },
      { status: 400 },
    );
  }

  if (!EMAIL_PATTERN.test(email)) {
    return NextResponse.json(
      { error: "Valid email is required." },
      { status: 400 },
    );
  }

  const q1 = answers.q1;
  const q2 = answers.q2;
  const q3 = answers.q3;
  const q4 = answers.q4;
  const q5 = answers.q5;
  const q6 = answers.q6;
  const q7 = answers.q7;

  if (
    !isQuizValue(q1) ||
    !isQuizValue(q2) ||
    !isQuizValue(q3) ||
    !isQuizValue(q4) ||
    !isQuizValue(q5) ||
    !isQuizValue(q6) ||
    !isQuizValue(q7)
  ) {
    return NextResponse.json(
      { error: "All seven quiz answers are required." },
      { status: 400 },
    );
  }

  const { score, riskLevel, tags, plan } = calculateRiskScore(
    answers as Record<string, string>,
  );
  const supabase = createAdminClient();

  const { data: lead, error: leadReadError } = await supabase
    .from("leads")
    .select("id,email")
    .eq("id", leadId)
    .eq("email", email)
    .maybeSingle();

  if (leadReadError) {
    return NextResponse.json({ error: leadReadError.message }, { status: 500 });
  }

  if (!lead) {
    return NextResponse.json(
      { error: "Lead not found for the provided leadId and email." },
      { status: 404 },
    );
  }

  const { error: insertError } = await supabase.from("quiz_answers").insert({
    lead_id: leadId,
    q1,
    q2,
    q3,
    q4,
    q5,
    q6,
    q7,
    total_score: score,
    risk_level: riskLevel,
    tags,
  });

  if (insertError) {
    return NextResponse.json({ error: insertError.message }, { status: 500 });
  }

  const degreeFields = getLeadDegreeFields(q1);

  const { data: updatedLead, error: updateError } = await supabase
    .from("leads")
    .update({
      ...degreeFields,
      quiz_result: riskLevel,
      quiz_score: score,
      main_tags: tags,
    })
    .eq("id", leadId)
    .eq("email", email)
    .select("id")
    .single();

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  if (!updatedLead) {
    return NextResponse.json({ error: "Lead update failed." }, { status: 500 });
  }

  const resend = getResendClient();
  let emailSent = false;
  let emailErrorMessage: string | null = null;

  if (resend) {
    const { error: emailError } = await resend.emails.send({
      from:
        process.env.RESEND_FROM_EMAIL || "RAPID4GRAD <onboarding@resend.dev>",
      to: email,
      subject: "你的研究行動清單",
      html:
        "<h1>" +
        plan.title +
        "</h1><ol>" +
        plan.steps.map((s) => "<li>" + s + "</li>").join("") +
        "</ol><a href='" +
        getSiteUrl() +
        "/dashboard/ai-command?tool=" +
        plan.tool +
        "'>開啟 AI 工具箱</a>",
    });

    if (emailError) {
      emailErrorMessage = emailError.message;
    } else {
      emailSent = true;
    }
  }

  return NextResponse.json({
    success: true,
    emailSent,
    emailError: emailErrorMessage,
  });
}
