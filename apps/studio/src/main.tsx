import React, { lazy } from 'react';
import ReactDOM from 'react-dom/client';
import { AuthGate } from './AuthGate';
import { LazyBoundary } from './shell/LazyBoundary';
// Self-hosted variable fonts (SIL OFL 1.1): no third-party requests, cached with the app.
import '@fontsource-variable/inter/opsz.css';
import '@fontsource-variable/mona-sans/wght.css';
import './styles/index.css';
import './shell/tokens.css';
import './shell/shell.css';

// The editor is its own chunk, so the sign-in screen paints without it. The download
// starts now, alongside the session check, so a signed-in user doesn't wait twice.
const loadApp = import('./App');
const App = lazy(() => loadApp.then((m) => ({ default: m.App })));

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AuthGate>
      <LazyBoundary label="Studio">
        <App />
      </LazyBoundary>
    </AuthGate>
  </React.StrictMode>,
);
