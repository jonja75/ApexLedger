import { Redirect } from 'expo-router';

// Deep-link landing for OAuth redirects (apexledger://auth-callback). The code exchange itself
// happens in sign-in.tsx via WebBrowser.openAuthSessionAsync; this just avoids an unmatched route.
export default function AuthCallback() {
  return <Redirect href="/" />;
}
