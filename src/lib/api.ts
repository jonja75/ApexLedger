import { FunctionsHttpError } from '@supabase/supabase-js';
import type { AuditResult, IntakeAnalysis } from '../types/intake.ts';
import { supabase } from './supabase';

export class ApiError extends Error {
  constructor(public code: string, message: string, public status?: number) {
    super(message);
  }
  get isPaywall() {
    return this.code === 'pro_required' || this.code === 'free_quota_exceeded';
  }
}

const FRIENDLY: Record<string, string> = {
  analysis_unavailable: 'The analysis engine is busy. Please try again in a moment.',
  analysis_blocked: "That input couldn't be analysed. Try a clearer photo or description.",
  no_food_detected: 'No food or drink detected in that input.',
  image_too_large: 'That image is too large. Try again.',
  rate_limited: 'Daily analysis limit reached. Try again tomorrow.',
  unauthorized: 'Your session expired. Please sign in again.',
};

async function invoke<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const payload = await error.context.json().catch(() => null);
      const code: string = payload?.error?.code ?? 'unknown_error';
      throw new ApiError(code, FRIENDLY[code] ?? payload?.error?.message ?? 'Something went wrong.', error.context.status);
    }
    throw new ApiError('network_error', 'Network error. Check your connection and try again.');
  }
  return data as T;
}

export type IntakeRequest = {
  localDate: string;
  text?: string;
  image?: { base64: string; mimeType: string; kind: 'label' | 'meal' };
  clarification?: { question: string; answer: string; previous: IntakeAnalysis };
};

export async function analyzeIntake(req: IntakeRequest): Promise<IntakeAnalysis> {
  const res = await invoke<{ analysis: IntakeAnalysis }>('analyze-intake', {
    mode: 'intake',
    local_date: req.localDate,
    text: req.text,
    image: req.image && { base64: req.image.base64, mime_type: req.image.mimeType, kind: req.image.kind },
    clarification: req.clarification,
  });
  return res.analysis;
}

export async function runAudit(localDate: string): Promise<AuditResult> {
  const res = await invoke<{ audit: AuditResult }>('analyze-intake', { mode: 'audit', local_date: localDate });
  return res.audit;
}

export async function deleteAccount(): Promise<void> {
  await invoke('delete-account', { confirm: 'DELETE' });
}
