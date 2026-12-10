/**
 * In-app subscriptions via RevenueCat (App Store / Google Play). Purchases
 * are attributed to the Panorist user id (`FeaturesWire.appUserId`), so the
 * server learns about them through RevenueCat's webhook; the app then asks
 * the server to sync and reads the plan from there, never from the device.
 */

import { Platform } from 'react-native';
import Purchases, { type PurchasesPackage } from 'react-native-purchases';

import { REVENUECAT_KEYS } from './config.ts';

const apiKey = Platform.OS === 'ios' ? REVENUECAT_KEYS.ios : REVENUECAT_KEYS.android;

let configured = false;
let currentUser: string | null = null;

/** In-app purchases are set up for this build. */
export const purchasesAvailable = apiKey !== '';

/** Configure (once) and log in as the Panorist user, so purchases are theirs. */
export async function identify(appUserId: string): Promise<void> {
  if (!purchasesAvailable || currentUser === appUserId) return;
  try {
    if (!configured) {
      Purchases.configure({ apiKey, appUserID: appUserId });
      configured = true;
    } else {
      await Purchases.logIn(appUserId);
    }
    currentUser = appUserId;
  } catch (err) {
    console.warn('[purchases] identify failed', err);
  }
}

/** On sign-out: back to an anonymous RevenueCat user. */
export async function forget(): Promise<void> {
  if (!configured || currentUser === null) return;
  currentUser = null;
  await Purchases.logOut().catch((err: unknown) => console.warn('[purchases] logOut failed', err));
}

/** The current offering's packages, yearly first. Empty when unavailable. */
export async function premiumPackages(): Promise<PurchasesPackage[]> {
  if (!configured) return [];
  const offerings = await Purchases.getOfferings();
  const packages = offerings.current?.availablePackages ?? [];
  const rank = (p: PurchasesPackage) =>
    p.packageType === 'ANNUAL' ? 0 : p.packageType === 'MONTHLY' ? 1 : 2;
  return [...packages].sort((a, b) => rank(a) - rank(b));
}

/** Buy a package. Resolves false when the user cancels; throws on failure. */
export async function buy(pkg: PurchasesPackage): Promise<boolean> {
  try {
    await Purchases.purchasePackage(pkg);
    return true;
  } catch (err) {
    if ((err as { userCancelled?: boolean | null }).userCancelled) return false;
    throw err;
  }
}

/** Re-attach earlier store purchases (new phone, reinstall) to this user. */
export async function restore(): Promise<void> {
  if (!configured) return;
  await Purchases.restorePurchases();
}

/** The platform's own subscription settings. */
export async function manageSubscriptions(): Promise<void> {
  if (!configured) return;
  await Purchases.showManageSubscriptions();
}
