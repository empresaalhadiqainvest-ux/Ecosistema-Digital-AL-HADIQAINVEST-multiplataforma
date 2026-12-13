import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';

function safeSessionGet(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSessionSet(key: string, val: string): void {
  try {
    window.sessionStorage.setItem(key, val);
  } catch {
    // ignore when storage is restricted
  }
}

async function clearStaleCachesAndReload(): Promise<void> {
  try {
    if ('caches' in window) {
      const names = await window.caches.keys();
      await Promise.all(names.map((n) => window.caches.delete(n)));
    }
  } catch {
    // ignore cache clear errors
  }
  window.location.reload();
}

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    const key = 'alhadiqa_preload_reload_ts';
    const last = Number(safeSessionGet(key) || '0');
    if (Date.now() - last > 15_000) {
      safeSessionSet(key, String(Date.now()));
      void clearStaleCachesAndReload();
    }
  });

  if (import.meta.env.PROD) {
    registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, registration) {
        if (registration) {
          setInterval(() => {
            registration.update().catch(() => {});
          }, 60 * 60 * 1000);
        }
      },
      onOfflineReady() {
        console.info('AL-HADIQA INVEST App lista para uso sin conexión.');
      },
    });
  } else if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistrations()
      .then(async (registrations) => {
        const hadController = Boolean(navigator.serviceWorker.controller);
        let removedProdSw = false;
        await Promise.all(
          registrations.map(async (reg) => {
            const scriptUrl = reg.active?.scriptURL || reg.waiting?.scriptURL || reg.installing?.scriptURL || '';
            if (scriptUrl.includes('dev-sw') || scriptUrl.includes('/sw.js')) {
              if (scriptUrl.includes('/sw.js')) removedProdSw = true;
              await reg.unregister();
            }
          })
        );
        if (removedProdSw && hadController && !safeSessionGet('alhadiqa_dev_sw_cleaned')) {
          safeSessionSet('alhadiqa_dev_sw_cleaned', '1');
          await clearStaleCachesAndReload();
        }
      })
      .catch(() => {});
  }
}

const rootElement = document.getElementById('root');
if (rootElement) {
  (window as Window & { __ALHADIQA_MARK_MOUNTED__?: () => void }).__ALHADIQA_MARK_MOUNTED__?.();
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </React.StrictMode>
  );
}
