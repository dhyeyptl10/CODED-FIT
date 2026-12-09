/** Opens Razorpay's own checkout window. Card and UPI details never touch our pages or server. */
export async function openCheckout(
  intent: { keyId: string; razorpayOrderId: string; amount: number; currency: string },
  prefill: { name?: string; email?: string; contact?: string }
): Promise<{ razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }> {
  if (!(window as any).Razorpay)
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('The payment window couldn’t load. Check your connection and try again.'));
      document.head.appendChild(script);
    });
  return new Promise((resolve, reject) => {
    const checkout = new (window as any).Razorpay({
      key: intent.keyId,
      order_id: intent.razorpayOrderId,
      amount: intent.amount,
      currency: intent.currency,
      name: 'CODED FIT',
      prefill,
      theme: { color: '#e5192b' },
      handler: resolve,
      modal: { ondismiss: () => reject(new Error('Payment was not completed. Your order is saved; you can pay from your orders page.')) }
    });
    checkout.on('payment.failed', () => reject(new Error('The payment didn’t go through. Try again or choose cash on delivery.')));
    checkout.open();
  });
}
