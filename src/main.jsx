import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { initLocalDatabase } from './services/database';
import './styles/variables.css';
import './styles/global.css';
import './styles/layout.css';
import './styles/responsive.css';

// Initialize Dexie IndexedDB offline stores at boot
initLocalDatabase();

// Register Service Worker for offline PWA shell caching
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .catch(() => {
        // Ignore registration errors in unsupported contexts
      });
  });
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
