import { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Al-Hadiqa Invest - ErrorBoundary caught an error:', error, errorInfo);

    const msg = error?.message || '';
    const isChunkOrModuleError =
      msg.includes('dynamically imported module') ||
      msg.includes('Failed to fetch') ||
      msg.includes('Importing a module script failed') ||
      msg.includes('Loading chunk') ||
      msg.includes('ChunkLoadError');

    if (isChunkOrModuleError && typeof window !== 'undefined') {
      try {
        const guardKey = 'alhadiqa_chunk_auto_reload_ts';
        const last = Number(window.sessionStorage.getItem(guardKey) || '0');
        if (Date.now() - last > 15_000) {
          window.sessionStorage.setItem(guardKey, String(Date.now()));
          this.clearCachesAndReload();
        }
      } catch {
        // ignore storage errors
      }
    }
  }

  private clearCachesAndReload = () => {
    const reload = () => window.location.reload();
    const tasks: Promise<unknown>[] = [];

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      tasks.push(
        navigator.serviceWorker
          .getRegistrations()
          .then((regs) => Promise.all(regs.map((r) => r.unregister())))
          .catch(() => {})
      );
    }

    if (typeof window !== 'undefined' && 'caches' in window) {
      tasks.push(
        window.caches
          .keys()
          .then((names) => Promise.all(names.map((n) => window.caches.delete(n))))
          .catch(() => {})
      );
    }

    Promise.all(tasks).finally(reload);
  };

  private handleReload = () => {
    this.clearCachesAndReload();
  };

  private handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  public render() {
    if (this.state.hasError) {
      const errorText = this.state.error?.message || 'Error inesperado al renderizar la aplicación.';

      return (
        <div
          role="alert"
          style={{
            minHeight: '100vh',
            backgroundColor: '#03140e',
            color: '#f8fafc',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
          }}
        >
          <div
            style={{
              maxWidth: '460px',
              width: '100%',
              background: 'rgba(6, 35, 25, 0.94)',
              border: '1px solid rgba(212, 175, 55, 0.42)',
              borderRadius: '18px',
              padding: '28px',
              textAlign: 'center',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.85)',
            }}
          >
            <div
              style={{
                width: '56px',
                height: '56px',
                margin: '0 auto 14px',
                borderRadius: '50%',
                background: 'rgba(212, 175, 55, 0.14)',
                border: '1px solid rgba(212, 175, 55, 0.4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#f7d56e',
              }}
            >
              <svg width="28" height="28" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                />
              </svg>
            </div>
            <h2
              style={{
                margin: '0 0 10px',
                fontSize: '22px',
                fontWeight: 800,
                color: '#fde68a',
                fontFamily: 'Cinzel, Montserrat, serif',
              }}
            >
              Al-Hadiqa Invest
            </h2>
            <p
              style={{
                margin: '0 0 14px',
                color: '#cbd5e1',
                fontSize: '14px',
                lineHeight: 1.55,
              }}
            >
              Ocurrió un error al renderizar la interfaz. Puedes reintentar o limpiar la caché del portal para cargar la versión actualizada.
            </p>
            <p
              style={{
                margin: '0 0 18px',
                padding: '10px 12px',
                borderRadius: '10px',
                background: 'rgba(1, 12, 8, 0.78)',
                border: '1px solid rgba(248, 113, 113, 0.3)',
                color: '#fca5a5',
                fontSize: '12px',
                wordBreak: 'break-word',
              }}
            >
              {errorText.slice(0, 240)}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <button
                type="button"
                onClick={this.handleReload}
                className="btn"
                style={{ width: '100%', justifyContent: 'center' }}
              >
                Limpiar caché y recargar
              </button>
              <button
                type="button"
                onClick={this.handleRetry}
                className="btn btn--ghost"
                style={{ width: '100%', justifyContent: 'center' }}
              >
                Reintentar
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

