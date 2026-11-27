// POST /functions/v1/delete-account
// App Store Guideline 5.1.1(v): users must be able to delete their account in-app.
// Deletes the auth user; all ledger data cascades via ON DELETE CASCADE.
// Store subscriptions are managed by Apple/Google and must be cancelled by the user there —
// the client shows that notice before calling this.

import { adminClient, corsHeaders, errorResponse, json, requireUser } from '../_shared/http.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return errorResponse('method_not_allowed', 405);
  const auth = await requireUser(req);
  if (auth instanceof Response) return auth;

  const body = await req.json().catch(() => ({}));
  if (body?.confirm !== 'DELETE') return errorResponse('confirmation_required', 400);

  const { error } = await adminClient().auth.admin.deleteUser(auth.user.id);
  if (error) {
    console.error('delete_user_failed', error.message);
    return errorResponse('delete_failed', 500);
  }
  return json({ ok: true });
});
