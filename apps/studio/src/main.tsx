import React, { lazy } from 'react';
import ReactDOM from 'react-dom/client';
import { AuthGate } from './AuthGate';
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
if (import.meta.env.VITE_SPEED_REPORTS === '1') void import('./speed');
const App = lazy(() => loadEditor().then((m) => ({ default: m.App })));

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AuthGate>
      <LazyBoundary label="Studio">
        <App />
      </LazyBoundary>
    </AuthGate>
  </React.StrictMode>,
);
