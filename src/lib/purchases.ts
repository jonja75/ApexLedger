import { Platform } from 'react-native';
import Purchases, { LOG_LEVEL, type CustomerInfo, type PurchasesOffering, type PurchasesPackage } from 'react-native-purchases';
import { ENV } from './env';

let configured = false;

const apiKey = () => {
  const key = Platform.OS === 'ios' ? ENV.revenueCatIosKey : ENV.revenueCatAndroidKey;
  // Treat empty or template placeholder keys (e.g. appl_XXXX) as "not configured".
  return key && !/X{6,}/.test(key) ? key : '';
};

export function isPurchasesAvailable(): boolean {
  return Platform.OS !== 'web' && !!apiKey();
}

/** Configure once per launch. The Supabase user id is the RevenueCat app_user_id so the webhook can map it. */
export async function configurePurchases(appUserId: string): Promise<void> {
  if (!isPurchasesAvailable()) return;
  if (!configured) {
    if (__DEV__) Purchases.setLogLevel(LOG_LEVEL.WARN);
    try {
      Purchases.configure({ apiKey: apiKey(), appUserID: appUserId });
      configured = true;
    } catch (e) {
      console.warn('revenuecat_configure_failed', e);
    }
    return;
  }
  const current = await Purchases.getAppUserID();
  if (current !== appUserId) await Purchases.logIn(appUserId);
}

export async function resetPurchases(): Promise<void> {
  if (!configured) return;
  if (!(await Purchases.isAnonymous())) await Purchases.logOut().catch(() => {});
}

export const hasPro = (info: CustomerInfo | null) => !!info?.entitlements.active[ENV.entitlementId];

export async function getCustomerInfo(): Promise<CustomerInfo | null> {
  if (!configured) return null;
  return Purchases.getCustomerInfo();
}

export async function getCurrentOffering(): Promise<PurchasesOffering | null> {
  if (!configured) return null;
  const offerings = await Purchases.getOfferings();
  return offerings.current;
}

export async function purchase(pkg: PurchasesPackage): Promise<CustomerInfo | null> {
  try {
    const { customerInfo } = await Purchases.purchasePackage(pkg);
    return customerInfo;
  } catch (e: any) {
    if (e?.userCancelled) return null;
    throw e;
  }
}

export async function restore(): Promise<CustomerInfo> {
  return Purchases.restorePurchases();
}

export function onCustomerInfo(listener: (info: CustomerInfo) => void): () => void {
  if (!configured) return () => {};
  Purchases.addCustomerInfoUpdateListener(listener);
  return () => Purchases.removeCustomerInfoUpdateListener(listener);
}

/** Checks whether the store will grant a free trial for this package (first-time subscribers only). */
export async function trialEligible(pkg: PurchasesPackage): Promise<boolean> {
  if (Platform.OS === 'android') return !!pkg.product.introPrice || !!(pkg.product as any).defaultOption?.freePhase;
  const res = await Purchases.checkTrialOrIntroductoryPriceEligibility([pkg.product.identifier]);
  return res[pkg.product.identifier]?.status === Purchases.INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE;
}
