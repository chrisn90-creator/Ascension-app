import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import AuthGate from './App.jsx';

createRoot(document.getElementById('root')).render(<AuthGate />);

// Offline support: cache the app shell so it opens without a connection.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true })).catch(() => {});
}
