// POST /functions/v1/revenuecat-webhook  (deploy with --no-verify-jwt)
// RevenueCat → Supabase entitlement sync. The app calls Purchases.logIn(supabaseUserId), so
// app_user_id is the Supabase auth user id. Authenticated with a shared secret configured as the
// webhook "Authorization header" value in the RevenueCat dashboard.

import { adminClient, errorResponse, json } from '../_shared/http.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENTITLEMENT_ID = Deno.env.get('REVENUECAT_ENTITLEMENT_ID') ?? 'pro';

function timingSafeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  if (ea.length !== eb.length) return false;
  let diff = 0;
  for (let i = 0; i < ea.length; i++) diff |= ea[i]! ^ eb[i]!;
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return errorResponse('method_not_allowed', 405);
  const secret = Deno.env.get('REVENUECAT_WEBHOOK_SECRET');
  const provided = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!secret || !timingSafeEqual(provided, secret)) return errorResponse('unauthorized', 401);

  const payload = await req.json().catch(() => null);
  const ev = payload?.event;
  if (!ev?.type) return errorResponse('invalid_event', 400);
  if (ev.type === 'TEST') return json({ ok: true });

  // Collect every Supabase user id this event refers to (TRANSFER moves entitlements between ids).
  const ids: string[] = [ev.app_user_id, ...(ev.aliases ?? []), ...(ev.transferred_to ?? [])].filter(
    (id: unknown): id is string => typeof id === 'string' && UUID_RE.test(id),
  );
  if (!ids.length) return json({ ok: true, skipped: 'no_supabase_user_id' });

  const entitlementIds: string[] = ev.entitlement_ids ?? (ev.entitlement_id ? [ev.entitlement_id] : []);
  if (entitlementIds.length && !entitlementIds.includes(ENTITLEMENT_ID) && ev.type !== 'TRANSFER') {
    return json({ ok: true, skipped: 'other_entitlement' });
  }

  const admin = adminClient();
  const eventAt = ev.event_timestamp_ms ? new Date(ev.event_timestamp_ms).toISOString() : new Date().toISOString();

  if (ev.type === 'TRANSFER') {
    for (const id of ev.transferred_from ?? []) {
      if (UUID_RE.test(id)) await admin.from('entitlements').delete().eq('user_id', id);
    }
  }

  let expiresAt: string | null = ev.expiration_at_ms ? new Date(ev.expiration_at_ms).toISOString() : null;
  if (ev.type === 'EXPIRATION') expiresAt = eventAt;

  const targetId = ev.type === 'TRANSFER' ? (ev.transferred_to ?? []).find((i: string) => UUID_RE.test(i)) : ev.app_user_id;
  if (!targetId || !UUID_RE.test(targetId)) return json({ ok: true, skipped: 'non_uuid_target' });

  // Ignore out-of-order deliveries.
  const { data: existing } = await admin.from('entitlements').select('last_event_at').eq('user_id', targetId).maybeSingle();
  if (existing?.last_event_at && new Date(existing.last_event_at) > new Date(eventAt)) {
    return json({ ok: true, skipped: 'stale_event' });
  }

  const { error } = await admin.from('entitlements').upsert({
    user_id: targetId,
    entitlement_id: ENTITLEMENT_ID,
    product_id: ev.product_id ?? null,
    store: ev.store ?? null,
    period_type: ev.period_type ?? null,
    expires_at: expiresAt,
    will_renew: !['CANCELLATION', 'EXPIRATION', 'BILLING_ISSUE'].includes(ev.type),
    last_event_type: ev.type,
    last_event_at: eventAt,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    console.error('entitlement_upsert_failed', error.message);
    return errorResponse('db_error', 500); // non-2xx → RevenueCat retries
  }
  return json({ ok: true });
});
