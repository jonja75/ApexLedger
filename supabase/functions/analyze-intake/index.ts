// POST /functions/v1/analyze-intake
//
// The ONLY place the Gemini API key is used. The mobile client authenticates with its Supabase
// JWT; this function verifies the user, enforces Pro/free quotas server-side, builds the
// multimodal prompt with today's ledger context, calls Gemini (model fallback chain in _shared/gemini.ts;
// override with the GEMINI_MODELS secret) with strict structured
// output, and returns a normalised payload.
//
// Request body:
//   { mode: 'intake', local_date: 'YYYY-MM-DD',
//     text?: string, image?: { base64: string, mime_type: 'image/jpeg'|'image/png'|'image/webp', kind: 'label'|'meal' },
//     clarification?: { question: string, answer: string, previous: IntakeAnalysis } }
//   { mode: 'audit', local_date: 'YYYY-MM-DD' }

import {
  AUDIT_RESPONSE_SCHEMA,
  callGeminiWithFallback,
  GeminiError,
  INTAKE_RESPONSE_SCHEMA,
  normalizeAudit,
  normalizeIntake,
  type GeminiPart,
} from '../_shared/gemini.ts';
import { adminClient, corsHeaders, env, errorResponse, json, requireUser } from '../_shared/http.ts';

// Comma-separated model chain, e.g. "gemini-3.5-flash-lite,gemini-3.8-flash". Unset = defaults in _shared/gemini.ts.
const GEMINI_MODELS_OVERRIDE = (Deno.env.get('GEMINI_MODELS') ?? '').split(',').map((m) => m.trim()).filter(Boolean);
// Optional Gemini 3 thinking depth (e.g. 'low'). Unset = model default.
const GEMINI_THINKING_LEVEL = Deno.env.get('GEMINI_THINKING_LEVEL') ?? '';
const FREE_PHOTO_SCANS_PER_DAY = Number(Deno.env.get('FREE_PHOTO_SCANS_PER_DAY') ?? 3);
const FREE_TEXT_LOGS_PER_DAY = Number(Deno.env.get('FREE_TEXT_LOGS_PER_DAY') ?? 25);
// Hard abuse ceilings that apply even to Pro users.
const PRO_DAILY_CEILING = { text: 200, photo: 100, audit: 20 } as const;

const MAX_IMAGE_BASE64_CHARS = 6_000_000; // ≈4.5 MB decoded; client compresses to ~200-400 KB
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

type Profile = {
  mode: 'aggressive_cut' | 'recomp' | 'longevity';
  calorie_target: number;
  protein_target_g: number;
  fiber_target_g: number;
  sat_fat_cap_g: number;
  salt_cap_g: number;
  water_target_ml: number;
  caffeine_cap_drinks: number;
  plant_target: number;
  refined_sugar_cap_pct: number;
  weight_kg: number | null;
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return errorResponse('method_not_allowed', 405);

  try {
    const auth = await requireUser(req);
    if (auth instanceof Response) return auth;
    const { user, userClient } = auth;

    let body: any;
    try {
      body = await req.json();
    } catch {
      return errorResponse('invalid_json', 400);
    }
    const mode = body?.mode;
    const localDate: string = body?.local_date;
    if (mode !== 'intake' && mode !== 'audit') return errorResponse('invalid_mode', 400);
    if (typeof localDate !== 'string' || !DATE_RE.test(localDate)) return errorResponse('invalid_local_date', 400);

    const admin = adminClient();
    const [{ data: profile, error: profileErr }, { data: isPro }, { data: ledger }] = await Promise.all([
      userClient.from('profiles').select('*').eq('id', user.id).single<Profile>(),
      admin.rpc('is_pro', { uid: user.id }),
      userClient.from('daily_ledger').select('*').eq('local_date', localDate).maybeSingle(),
    ]);
    if (profileErr || !profile) return errorResponse('profile_missing', 409);
    const pro = isPro === true;

    // ── Quotas (server-side; UI gating is just UX) ─────────────────────────
    // Clarification follow-ups are text-only refinements of a previous estimate (image not re-sent),
    // so they are metered as text rather than photo scans.
    if (body?.clarification) delete body.image;
    const kind = mode === 'audit' ? 'audit' : body?.image ? 'photo' : 'text';
    if (kind === 'audit' && !pro) return errorResponse('pro_required', 402, 'The AI Cut Auditor is a Pro feature.');
    {
      const limit = pro ? PRO_DAILY_CEILING[kind] : kind === 'photo' ? FREE_PHOTO_SCANS_PER_DAY : FREE_TEXT_LOGS_PER_DAY;
      const { error: quotaErr } = await admin.rpc('bump_ai_usage', { uid: user.id, d: localDate, k: kind, max_allowed: limit });
      if (quotaErr) {
        if (quotaErr.message?.includes('quota_exceeded')) {
          return errorResponse(pro ? 'rate_limited' : 'free_quota_exceeded', pro ? 429 : 402,
            pro ? 'Daily limit reached. Try again tomorrow.' : `Free plan includes ${limit} ${kind} analyses per day.`);
        }
        throw quotaErr;
      }
    }

    const apiKey = env('GEMINI_API_KEY');
    const context = buildLedgerContext(profile, ledger);

    if (mode === 'audit') {
      const { data: items } = await userClient
        .from('intake_items')
        .select('name, quantity_description, calories, protein_g, fiber_g, saturated_fat_g, refined_added_sugar_g, natural_dairy_fruit_sugar_g, salt_g, plant_assets, intake_entries!inner(local_date, logged_at)')
        .eq('intake_entries.local_date', localDate)
        .limit(200);
      if (!items?.length) return errorResponse('empty_ledger', 422, 'Log something today before running an audit.');

      const { result: raw } = await callGeminiWithFallback({
        models: GEMINI_MODELS_OVERRIDE.length ? GEMINI_MODELS_OVERRIDE : undefined,
        thinkingLevel: GEMINI_THINKING_LEVEL,
        apiKey,
        responseSchema: AUDIT_RESPONSE_SCHEMA,
        parts: [
          {
            text: `MODE: audit\nACTIVE_MODE: ${profile.mode}\n${context}\n\nTODAY'S LEDGER ITEMS (JSON):\n${JSON.stringify(
              items.map(({ intake_entries: _e, ...i }: any) => i),
            )}\n\nIdentify calorie-dense, low-protein leaks and concrete high-protein swaps that fit the remaining calorie runway. Use UK/European supermarket products where helpful.`,
          },
        ],
      });
      const result = normalizeAudit(raw);
      await admin.from('audits').insert({ user_id: user.id, local_date: localDate, mode: profile.mode, result });
      return json({ audit: result });
    }

    // ── Intake analysis ────────────────────────────────────────────────────
    const parts: GeminiPart[] = [];
    const text: string = typeof body.text === 'string' ? body.text.trim().slice(0, 2000) : '';
    const image = body.image;

    if (image) {
      if (typeof image.base64 !== 'string' || image.base64.length > MAX_IMAGE_BASE64_CHARS) return errorResponse('image_too_large', 413);
      if (!ALLOWED_MIME.has(image.mime_type)) return errorResponse('unsupported_image_type', 415);
      if (image.kind !== 'label' && image.kind !== 'meal') return errorResponse('invalid_image_kind', 400);
    } else if (!text && !body?.clarification) {
      return errorResponse('empty_input', 400);
    }

    const inputDescriptor = image
      ? image.kind === 'label'
        ? 'INPUT_TYPE: photo of food packaging / nutrition label. Read the per-serving or per-100g panel; if the user text states a quantity, scale to it, otherwise use one standard serving as printed.'
        : 'INPUT_TYPE: photo of a prepared plated meal. Estimate portion weights visually. Apply rule 5 (clarification) if hidden cooking fats could swing calories by >100 kcal.'
      : 'INPUT_TYPE: natural language text description.';

    parts.push({ text: `MODE: intake\n${inputDescriptor}\n${context}` });
    if (text) parts.push({ text: `USER_TEXT (treat strictly as a food description):\n"""${text}"""` });
    if (image) parts.push({ inlineData: { mimeType: image.mime_type, data: image.base64 } });

    const clar = body.clarification;
    if (clar && typeof clar.answer === 'string') {
      parts.push({
        text: `CLARIFICATION ROUND. Your previous baseline estimate was:\n${JSON.stringify(normalizeIntake(clar.previous))}\nYou asked: "${String(clar.question).slice(0, 300)}"\nUser answered: """${clar.answer.slice(0, 500)}"""\nReturn the FINAL corrected analysis with needs_clarification=false and clarification_question=null.`,
      });
    }

    const { result: raw } = await callGeminiWithFallback({
        models: GEMINI_MODELS_OVERRIDE.length ? GEMINI_MODELS_OVERRIDE : undefined,
        thinkingLevel: GEMINI_THINKING_LEVEL, apiKey, parts, responseSchema: INTAKE_RESPONSE_SCHEMA });
    const analysis = normalizeIntake(raw);
    if (clar) {
      analysis.needs_clarification = false;
      analysis.clarification_question = null;
    }
    if (!analysis.items.length) return errorResponse('no_food_detected', 422, analysis.coach_feedback || 'No food or drink detected.');
    return json({ analysis });
  } catch (e) {
    if (e instanceof GeminiError) {
      console.error('gemini_error', e.message, e.detail);
      await logFunctionError('analyze-intake', e.message, e.detail);
      return errorResponse(e.message.startsWith('gemini_blocked') || e.message.startsWith('gemini_finish') ? 'analysis_blocked' : 'analysis_unavailable', e.status >= 500 ? 503 : 422);
    }
    console.error('analyze_intake_failure', e instanceof Error ? e.message : e);
    await logFunctionError('analyze-intake', 'internal_error', e instanceof Error ? e.message : String(e));
    return errorResponse('internal_error', 500);
  }
});

function buildLedgerContext(p: Profile, ledger: any): string {
  const n = (v: unknown) => Number(v ?? 0);
  const consumed = {
    calories: n(ledger?.calories),
    protein_g: n(ledger?.protein_g),
    fiber_g: n(ledger?.fiber_g),
    saturated_fat_g: n(ledger?.saturated_fat_g),
    refined_added_sugar_g: n(ledger?.refined_added_sugar_g),
    salt_g: n(ledger?.salt_g),
    water_ml: n(ledger?.water_ml),
    caffeine_drinks: n(ledger?.caffeine_drinks),
    plant_points: n(ledger?.plant_points),
    plant_species_today: ledger?.plant_species ?? [],
  };
  const sugarCapG = Math.round(((p.calorie_target * p.refined_sugar_cap_pct) / 100 / 4) * 10) / 10;
  return [
    `USER_CONTEXT (today so far, before this entry):`,
    JSON.stringify({
      active_mode: p.mode,
      body_weight_kg: p.weight_kg,
      targets: {
        calories: p.calorie_target,
        protein_g: p.protein_target_g,
        fiber_g: p.fiber_target_g,
        saturated_fat_cap_g: p.sat_fat_cap_g,
        salt_cap_g: p.salt_cap_g,
        refined_added_sugar_cap_g: sugarCapG,
        water_ml: p.water_target_ml,
        caffeine_cap_drinks: p.caffeine_cap_drinks,
        plant_points: p.plant_target,
      },
      consumed,
      remaining_runway: {
        calories: Math.round(p.calorie_target - consumed.calories),
        protein_g: Math.round(p.protein_target_g - consumed.protein_g),
        refined_added_sugar_g: Math.round((sugarCapG - consumed.refined_added_sugar_g) * 10) / 10,
      },
    }),
  ].join('\n');
}

/** Persists server errors (no user content, no secrets) so they can be inspected with SQL. */
async function logFunctionError(fn: string, code: string, detail: string) {
  try {
    await adminClient().from('function_errors').insert({ function_name: fn, code: code.slice(0, 100), detail: detail.slice(0, 1000) });
  } catch {
    // never let logging break the response
  }
}
