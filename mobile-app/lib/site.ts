/**
 * The website the app shows. Set EXPO_PUBLIC_WEB_BASE (mobile-app/.env) to where it runs:
 * the shop's address once it is online, or this computer's Wi-Fi address while testing on a phone.
 * Without it: the same computer as the API, on the website's port (3000).
 */
import { API_BASE } from './api';

function resolveSite(): string {
  const env = process.env.EXPO_PUBLIC_WEB_BASE;
  if (env) return env.replace(/\/$/, '');
  return API_BASE.replace(/\/api$/, '').replace(/:\d+$/, ':3000');
}

export const SITE = resolveSite();
export const SITE_ORIGIN = (SITE.match(/^https?:\/\/[^/]+/) ?? [SITE])[0];

/** Pages that belong in the app: the site itself, and the payment provider's checkout. */
export const STAYS_IN_APP = (url: string) =>
  url.startsWith(SITE_ORIGIN) || /^https:\/\/([a-z0-9-]+\.)*razorpay\.com(\/|$)/i.test(url) || url === 'about:blank' || url.startsWith('data:') || url.startsWith('blob:');
