/** Origin of the web app, which serves the JSON API and the auth proxy. */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000').replace(
  /\/$/,
  '',
);

/** RevenueCat public SDK keys (per platform). Unset = in-app purchases off. */
export const REVENUECAT_KEYS = {
  ios: process.env.EXPO_PUBLIC_RC_IOS_KEY ?? '',
  android: process.env.EXPO_PUBLIC_RC_ANDROID_KEY ?? '',
};
