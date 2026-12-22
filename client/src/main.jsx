import './instrument.js';
import React from 'react';
import ReactDOM from 'react-dom/client';
import * as Sentry from '@sentry/react';
import App from './app/App.jsx';
import { startSessionKeeper } from './api/client.js';
// Registers UI icons offline + caps Iconify API retries (stops CDN request storms).
import './icons/setupIconify.js';

// Core CSS imports
import './index.css';

startSessionKeeper();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Sentry.ErrorBoundary fallback={<p>An unexpected error has occurred. Please refresh the page.</p>}>
      <App />
    </Sentry.ErrorBoundary>
  </React.StrictMode>
);
