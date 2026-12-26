import { createMainnetPreview } from './arenaMainnetPreview.js';

const app = createMainnetPreview(process.env);
app.listen(Number(process.env.PORT || 3103), '127.0.0.1', () =>
  console.log('Dream Arena read-only mainnet preview listening'));
