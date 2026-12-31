import React, { lazy } from 'react';
import ReactDOM from 'react-dom/client';
import { AuthGate, useAuth } from './AuthGate';
import { editorSeenBefore, loadEditor, preloadEditor } from './editorChunk';
import { LazyBoundary } from './shell/LazyBoundary';
// Self-hosted variable fonts (SIL OFL 1.1): no third-party requests, cached with the app.
import '@fontsource-variable/inter/opsz.css';
import '@fontsource-variable/mona-sans/wght.css';
import './styles/index.css';
import './shell/tokens.css';
import './shell/shell.css';

// The editor is its own chunk, so the sign-in screen paints without it. A browser that has
// opened the editor before starts the download now, alongside the session check.
if (editorSeenBefore()) preloadEditor();
// Off unless a build asks for it, so self-hosted Studios send nothing.
if (import.meta.env.VITE_SPEED_REPORTS === '1') {
  void Promise.all([import('./speed'), import('./apiConfig')]).then(([speed, { API_BASE }]) => speed.startSpeedReport(speed.pageOf(window.location.search), API_BASE));
}
const App = lazy(() => loadEditor().then((m) => ({ default: m.App })));

/** Only the server's admin ever downloads it (docs/ADMIN.md). */
const AdminApp = lazy(() => import('./admin/AdminApp').then((m) => ({ default: m.AdminApp })));

function Root() {
  const auth = useAuth();
  const admin = auth.mode === 'session' && auth.admin && new URLSearchParams(window.location.search).get('page') === 'admin';
  return admin ? (
    <LazyBoundary label="the admin">
      <AdminApp />
    </LazyBoundary>
  ) : (
    <LazyBoundary label="Studio">
      <App />
    </LazyBoundary>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AuthGate>
      <Root />
    </AuthGate>
  </React.StrictMode>,
);
