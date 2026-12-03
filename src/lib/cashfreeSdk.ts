interface CashfreeCheckoutResult {
  error?: { message?: string };
  redirect?: boolean;
}

interface CashfreeInstance {
  checkout: (options: {
    paymentSessionId: string;
    redirectTarget?: '_self' | '_blank' | '_top' | '_modal';
  }) => Promise<CashfreeCheckoutResult>;
}

export type CashfreeSdkMode = 'sandbox' | 'production';

declare global {
  interface Window {
    Cashfree?: (options: { mode: CashfreeSdkMode }) => CashfreeInstance;
  }
}

const CASHFREE_SDK_URL = 'https://sdk.cashfree.com/js/v3/cashfree.js';
let sdkLoadPromise: Promise<void> | null = null;

export function loadCashfreeSdk(mode: CashfreeSdkMode = 'sandbox'): Promise<CashfreeInstance> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Cashfree SDK requires a browser environment.'));
  }
  const safeMode: CashfreeSdkMode = mode === 'production' ? 'production' : 'sandbox';
  if (window.Cashfree) {
    return Promise.resolve(window.Cashfree({ mode: safeMode }));
  }
  if (!sdkLoadPromise) {
    sdkLoadPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(`script[src="${CASHFREE_SDK_URL}"]`);
      if (existing) {
        existing.addEventListener('load', () => resolve());
        existing.addEventListener('error', () => reject(new Error('Unable to load Cashfree SDK.')));
        return;
      }

      const script = document.createElement('script');
      script.src = CASHFREE_SDK_URL;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        sdkLoadPromise = null;
        reject(new Error('Unable to load Cashfree SDK.'));
      };
      document.head.appendChild(script);
    });
  }

  return sdkLoadPromise.then(() => {
    if (!window.Cashfree) {
      throw new Error('Cashfree SDK failed to initialize.');
    }
    return window.Cashfree({ mode: safeMode });
  });
}
