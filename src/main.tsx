import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import './app/styles.css';

// The docs' typeface, when the build has it (see scripts/fetch-fonts.mjs).
import.meta.glob('./app/fonts/fonts.css', { eager: true });

const root = document.getElementById('root');
if (!root) throw new Error('The page has no #root.');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
