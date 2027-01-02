import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { initGA } from './database/analytics';

import { expireRetryBuffers } from './features/exam/retryStorage';

expireRetryBuffers();
window.addEventListener('pageshow', expireRetryBuffers);
window.setInterval(expireRetryBuffers, 60 * 60 * 1000);

// Initialize analytics
initGA();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
