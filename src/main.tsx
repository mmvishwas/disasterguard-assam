import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

class ErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[DisasterGuard] Render crash:', error, info);
  }

  render() {
    if (this.state.error) {
      const err = this.state.error as Error;
      return (
        <div style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#0B1120',
          fontFamily: 'monospace',
          padding: '2rem',
        }}>
          <div style={{
            background: '#1e293b',
            border: '1px solid #ef4444',
            borderRadius: '12px',
            padding: '2rem',
            maxWidth: '800px',
            width: '100%',
          }}>
            <div style={{ color: '#ef4444', fontSize: '1.2rem', fontWeight: 'bold', marginBottom: '1rem' }}>
              ⚠️ DisasterGuard — Startup Error
            </div>
            <div style={{ color: '#fbbf24', marginBottom: '0.5rem', fontSize: '0.95rem' }}>
              {err.message}
            </div>
            <pre style={{
              color: '#94a3b8',
              fontSize: '0.75rem',
              overflowX: 'auto',
              background: '#0f172a',
              padding: '1rem',
              borderRadius: '8px',
              marginTop: '1rem',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}>
              {err.stack}
            </pre>
            <button
              onClick={() => window.location.reload()}
              style={{
                marginTop: '1rem',
                padding: '0.5rem 1.5rem',
                background: '#3b82f6',
                color: 'white',
                border: 'none',
                borderRadius: '8px',
                cursor: 'pointer',
                fontSize: '0.9rem',
              }}
            >
              🔄 Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  document.body.innerHTML = '<div style="color:red;padding:2rem">ERROR: #root element not found in index.html</div>';
} else {
  createRoot(rootElement).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
}
