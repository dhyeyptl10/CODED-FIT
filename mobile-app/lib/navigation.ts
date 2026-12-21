export type Destination = 'internal' | 'external' | 'block';

/** Keep checkout frames in place, but never dispatch arbitrary protocols to the OS. */
export function destination(raw: string, store: string, topFrame = true): Destination {
  if (!raw || /[\s\u0000-\u001f\\]/.test(raw)) return 'block';
  if (raw === 'about:blank' || raw.startsWith('blob:' + store + '/')) return 'internal';
  if (/^(?:upi|gpay|phonepe|paytmmp):\/\/pay(?:\?|$)/i.test(raw)) return 'external';
  if (topFrame && /^(?:tel:\+?[\d()-]+$|mailto:|whatsapp:\/\/send\?)/i.test(raw)) return 'external';
  try {
    const url = new URL(raw);
    if (url.username || url.password) return 'block';
    if ((url.protocol === 'http:' || url.protocol === 'https:') && url.origin === store) return 'internal';
    if (url.protocol !== 'https:') return 'block';
    if (!topFrame || (!url.port && /(^|\.)razorpay\.com$/.test(url.hostname))) return 'internal';
    return 'external';
  } catch { return 'block'; }
}
