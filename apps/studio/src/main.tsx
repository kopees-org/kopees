import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { AuthGate } from './AuthGate';
// Self-hosted variable fonts (SIL OFL 1.1): no third-party requests, cached with the app.
import '@fontsource-variable/inter/opsz.css';
import '@fontsource-variable/mona-sans/wght.css';
import './styles.css';
import './shell/tokens.css';
import './shell/shell.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AuthGate>
      <App />
    </AuthGate>
  </React.StrictMode>,
);
