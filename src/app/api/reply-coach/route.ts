import { z } from "zod";
import { getAccess } from "@/lib/access";
import { AppError, handleRouteError } from "@/lib/errors";
import { assertSameOrigin, readJson } from "@/lib/http";
import { COACH_IDEAS, REPLY_EXAMPLES } from "@/lib/reply-coach";
import { getSupabaseServerClient } from "@/lib/supabase/server";

const input = z.union([z.strictObject({
  example: z.enum(Object.keys(REPLY_EXAMPLES) as Array<keyof typeof REPLY_EXAMPLES>),
}), z.strictObject({
  idea: z.enum(Object.keys(COACH_IDEAS) as Array<keyof typeof COACH_IDEAS>),
})]);

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const choice = input.parse(await readJson(request, 256));
    const access = await getAccess();
    if (!access?.is_active || access.must_change_password || !access.is_plus) {
      throw new AppError("Your own active Loveline Plus plan is required.", 403, "plus_required");
    }
    const key = process.env.GEMINI_API_KEY;
    if (!key || process.env.REPLY_COACH_ENABLED !== "1") {
      throw new AppError("The reply coach is currently unavailable.", 503, "coach_unavailable");
    }

    const supabase = await getSupabaseServerClient();
    const { data: remaining, error } = await supabase.rpc("use_reply_coach");
    if (error?.code === "PT429") throw new AppError("You reached the monthly limit of 50 drafts.", 429, "monthly_limit");
    if (error?.code === "42501") throw new AppError("Your own active Loveline Plus plan is required.", 403, "plus_required");
    if (error) throw new AppError("The reply coach is currently unavailable.", 503);

    const model = process.env.GEMINI_REPLY_MODEL?.trim() || "gemini-3.1-flash-lite";
    if (!/^gemini-[a-z0-9.-]+$/.test(model)) {
      throw new AppError("The reply coach’s Gemini model is misconfigured.", 503, "coach_model_config");
    }
    const generate = (name: string) => fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${name}:generateContent`,
      {
        method: "POST",
        headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: "idea" in choice ? "Suggest one specific, considerate relationship activity in two or three sentences. Keep it optional, practical and easy to personalize." : "Write one short, natural reply to the fictional relationship message. Acknowledge feelings, avoid blame or assumptions, and respect boundaries. Return only the draft in plain text." }] },
          contents: [{ parts: [{ text: "idea" in choice ? COACH_IDEAS[choice.idea].message : REPLY_EXAMPLES[choice.example].message }] }],
          generationConfig: { maxOutputTokens: 256, temperature: 0.65 },
        }),
        signal: AbortSignal.timeout(8000),
      },
    );

    let response: Response;
    try {
      response = await generate(model);
      if (response.status === 404 && !process.env.GEMINI_REPLY_MODEL && model !== "gemini-2.5-flash-lite") {
        response = await generate("gemini-2.5-flash-lite");
      }
    } catch {
      throw new AppError("The reply coach couldn’t connect. Try again later.", 502);
    }
    if (response.status === 429) {
      throw new AppError("Gemini’s usage limit was reached. Try later or check the project’s API quota.", 429, "gemini_quota");
    }
    if (response.status === 404) {
      throw new AppError("The configured Gemini model is unavailable for this project.", 503, "gemini_model_unavailable");
    }
    if (!response.ok) {
      const failure = await response.json().catch(() => null) as {
        error?: { details?: Array<{ reason?: string }> };
      } | null;
      const invalidKey = Array.isArray(failure?.error?.details)
        && failure.error.details.some(detail => detail.reason === "API_KEY_INVALID");
      if (invalidKey || response.status === 401 || response.status === 403) {
        throw new AppError("Gemini rejected the API key or project permissions.", 503, "gemini_access");
      }
      if (response.status === 400) {
        throw new AppError("Gemini rejected the request. Check the project’s API access and billing settings.", 503, "gemini_request");
      }
      throw new AppError("Gemini is temporarily unavailable. Try again later.", 503, "gemini_unavailable");
    }
    const data = await response.json() as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
    };
    const draft = data.candidates?.[0]?.content?.parts?.filter(part => !part.thought)
      .map(part => part.text ?? "").join("").trim();
    if (!draft) throw new AppError("No draft was returned. Try another example.", 502);
    return Response.json({ draft, remaining }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return handleRouteError("reply-coach", error);
  }
}
