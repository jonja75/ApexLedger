// Run: node --experimental-strip-types --test supabase/functions/_shared/gemini.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { callGemini, callGeminiWithFallback, INTAKE_RESPONSE_SCHEMA, normalizeAudit, normalizeIntake, SYSTEM_INSTRUCTION } from './gemini.ts';

test('normalizeIntake recomputes totals from items and sanitises numbers', () => {
  const out = normalizeIntake({
    items: [
      { name: 'Greek yoghurt 0%', quantity_description: '170g', calories: '97', protein_g: 17, fiber_g: 0, saturated_fat_g: 0.2, refined_added_sugar_g: 0, natural_dairy_fruit_sugar_g: 6.1, salt_g: 0.1, water_ml: 0, caffeine_drinks: 0, plant_assets: [], is_packaged_product: true },
      { name: 'Blueberries', quantity_description: '80g', calories: 46, protein_g: 0.6, fiber_g: 2, saturated_fat_g: -5, refined_added_sugar_g: NaN, natural_dairy_fruit_sugar_g: 8, salt_g: 0, water_ml: 0, caffeine_drinks: 0, plant_assets: ['Blueberries', 'Blueberries', ' '], is_packaged_product: false },
    ],
    totals: { calories: 99999 }, // wrong on purpose — must be ignored
    needs_clarification: false,
    clarification_question: null,
    coach_feedback: 'Solid protein hit.',
  });
  assert.equal(out.totals.calories, 143);
  assert.equal(out.totals.protein_g, 17.6);
  assert.equal(out.totals.natural_dairy_fruit_sugar_g, 14.1);
  assert.equal(out.totals.refined_added_sugar_g, 0);
  assert.equal(out.items[1]!.saturated_fat_g, 0);
  assert.deepEqual(out.items[1]!.plant_assets, ['Blueberries']);
});

test('clarification flag requires a question', () => {
  assert.equal(normalizeIntake({ items: [], needs_clarification: true, clarification_question: '' }).needs_clarification, false);
  const q = normalizeIntake({ items: [], needs_clarification: true, clarification_question: 'Oil or butter?' });
  assert.equal(q.needs_clarification, true);
  assert.equal(q.clarification_question, 'Oil or butter?');
});

test('normalizeAudit coerces enums and keeps signed deltas', () => {
  const a = normalizeAudit({ verdict: 'bogus', headline: 'x', leaks: [{ item_name: 'Pistachios', calories: 280, protein_g: 10, protein_per_100kcal: 3.6, reason: 'dense', severity: 'extreme' }], swaps: [{ replace: 'a', with: 'b', calories_delta: -180, protein_delta_g: 22, rationale: 'r' }], runway_plan: { remaining_calories: -120, remaining_protein_g: 40, suggestion: 's' }, guardrail_flags: ['salt', 3] });
  assert.equal(a.verdict, 'at_risk');
  assert.equal(a.leaks[0]!.severity, 'medium');
  assert.equal(a.swaps[0]!.calories_delta, -180);
  assert.equal(a.runway_plan.remaining_calories, -120);
  assert.deepEqual(a.guardrail_flags, ['salt']);
});

test('callGemini sends system instruction + structured output config and parses JSON', async () => {
  let captured: any;
  const fakeFetch = (async (url: string, init: any) => {
    captured = { url, headers: init.headers, body: JSON.parse(init.body) };
    return new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"ok":true}' }] } }] }), { status: 200 });
  }) as unknown as typeof fetch;
  const res = await callGemini({ apiKey: 'k', parts: [{ text: 'hi' }], responseSchema: INTAKE_RESPONSE_SCHEMA, fetchImpl: fakeFetch });
  assert.deepEqual(res, { ok: true });
  assert.match(captured.url, /models\/gemini-3\.5-flash-lite:generateContent$/);
  assert.equal(captured.headers['x-goog-api-key'], 'k');
  assert.equal(captured.body.generationConfig.responseMimeType, 'application/json');
  assert.equal(captured.body.systemInstruction.parts[0].text, SYSTEM_INSTRUCTION);
  assert.ok(SYSTEM_INSTRUCTION.includes('Only refined/added sugar counts against the user\'s 9% daily calorie cap.'));
});

test('callGemini retries on 503 then succeeds; does not retry 400', async () => {
  let calls = 0;
  const flaky = (async () => {
    calls++;
    if (calls === 1) return new Response('busy', { status: 503 });
    return new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"n":1}' }] } }] }), { status: 200 });
  }) as unknown as typeof fetch;
  assert.deepEqual(await callGemini({ apiKey: 'k', parts: [], responseSchema: {}, fetchImpl: flaky }), { n: 1 });
  assert.equal(calls, 2);

  let badCalls = 0;
  const bad = (async () => {
    badCalls++;
    return new Response('bad', { status: 400 });
  }) as unknown as typeof fetch;
  await assert.rejects(callGemini({ apiKey: 'k', parts: [], responseSchema: {}, fetchImpl: bad }), /gemini_http_400/);
  assert.equal(badCalls, 1);
});

test('callGemini omits thinking config by default, sends it when set, and does not retry timeouts', async () => {
  let body: any;
  const ok = (async (_u: string, init: any) => {
    body = JSON.parse(init.body);
    return new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{}' }] } }] }), { status: 200 });
  }) as unknown as typeof fetch;
  await callGemini({ apiKey: 'k', parts: [], responseSchema: {}, fetchImpl: ok });
  assert.equal(body.generationConfig.thinkingConfig, undefined);
  await callGemini({ apiKey: 'k', parts: [], responseSchema: {}, thinkingLevel: 'low', fetchImpl: ok });
  assert.deepEqual(body.generationConfig.thinkingConfig, { thinkingLevel: 'low' });

  let calls = 0;
  const hang = ((_u: string, init: any) => {
    calls++;
    return new Promise((_res, rej) => init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
  }) as unknown as typeof fetch;
  await assert.rejects(callGemini({ apiKey: 'k', parts: [], responseSchema: {}, timeoutMs: 20, fetchImpl: hang }), /gemini_timeout/);
  assert.equal(calls, 1);
});

test('callGeminiWithFallback moves past overloaded/retired models and stops on hard errors', async () => {
  const seen: string[] = [];
  const f = (async (url: string) => {
    const m = /models\/([^:]+):/.exec(url)![1]!;
    seen.push(m);
    if (m === 'a') return new Response('busy', { status: 503 });
    if (m === 'b') return new Response('gone', { status: 404 });
    return new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"ok":1}' }] } }] }), { status: 200 });
  }) as unknown as typeof fetch;
  const out = await callGeminiWithFallback({ apiKey: 'k', parts: [], responseSchema: {}, models: ['a', 'b', 'c'], fetchImpl: f });
  assert.deepEqual(out.result, { ok: 1 });
  assert.equal(out.model, 'c');
  assert.deepEqual(seen, ['a', 'b', 'c']);

  const bad = (async () => new Response('bad key', { status: 400 })) as unknown as typeof fetch;
  await assert.rejects(callGeminiWithFallback({ apiKey: 'k', parts: [], responseSchema: {}, models: ['a', 'b'], fetchImpl: bad }), /gemini_http_400/);

  const allBusy = (async () => new Response('busy', { status: 503 })) as unknown as typeof fetch;
  await assert.rejects(callGeminiWithFallback({ apiKey: 'k', parts: [], responseSchema: {}, models: ['a', 'b'], fetchImpl: allBusy }), (e: any) => e.detail.includes('a: gemini_http_503') && e.detail.includes('b: gemini_http_503'));
});
