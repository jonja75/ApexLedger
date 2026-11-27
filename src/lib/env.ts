// Public, bundle-safe configuration only. Secrets (Gemini key, service role) live in Supabase.
function required(name: string, value: string | undefined): string {
  if (!value) {
    if (__DEV__) console.warn(`[ApexLedger] Missing ${name}. Copy .env.example to .env.`);
    return '';
  }
  return value;
}

export const ENV = {
  supabaseUrl: required('EXPO_PUBLIC_SUPABASE_URL', process.env.EXPO_PUBLIC_SUPABASE_URL),
  supabaseAnonKey: required('EXPO_PUBLIC_SUPABASE_ANON_KEY', process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY),
  revenueCatIosKey: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY ?? '',
  revenueCatAndroidKey: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY ?? '',
  termsUrl: process.env.EXPO_PUBLIC_TERMS_URL ?? 'https://apexledger.app/terms',
  privacyUrl: process.env.EXPO_PUBLIC_PRIVACY_URL ?? 'https://apexledger.app/privacy',
  entitlementId: 'pro',
  // Flip to true (in eas.json env) once the Google provider is configured in Supabase.
  googleSignInEnabled: process.env.EXPO_PUBLIC_GOOGLE_SIGNIN_ENABLED === 'true',
} as const;
