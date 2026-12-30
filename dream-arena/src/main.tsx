import {StrictMode, useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import { Buffer } from 'buffer';

// Polyfill Buffer globally for @ton/core and other SDKs in browser
if (typeof window !== 'undefined') {
  window.Buffer = Buffer;
}
if (typeof globalThis !== 'undefined') {
  globalThis.Buffer = Buffer;
}

import App from './App.tsx';
import './index.css';
import { finishSplash } from './lib/finishSplash';

function AppReady() {
  useEffect(() => {
    finishSplash();
  }, []);
  return <App />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppReady />
  </StrictMode>,
);

