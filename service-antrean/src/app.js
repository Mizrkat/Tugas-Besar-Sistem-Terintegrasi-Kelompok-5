import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { store } from './db/index.js';
import { errorHandler, notFound } from './errors.js';
import { requireApiKey } from './middleware/apiKey.js';
import antreanRouter from './routes/antrean.js';
import pasienRouter from './routes/pasien.js';
import poliRouter from './routes/poli.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const openapiPath = path.join(here, '..', 'openapi.yaml');
const publicDir = path.join(here, '..', 'public');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(publicDir, { index: false }));

app.get('/', (req, res) => {
  if (req.accepts(['html', 'json']) === 'html') {
    return res.sendFile(path.join(publicDir, 'index.html'));
  }
  res.json({ service: 'service-antrean', ui: '/', docs: '/docs', openapi: '/openapi.yaml', health: '/api/health' });
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'service-antrean', storage: store.name, time: new Date().toISOString() });
});

app.get('/openapi.yaml', (req, res) => {
  res.type('text/yaml').send(fs.readFileSync(openapiPath, 'utf8'));
});

app.get('/docs', (req, res) => {
  res.type('html').send(`<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Service Antrean - API Docs</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>window.ui = SwaggerUIBundle({ url: '/openapi.yaml', dom_id: '#swagger-ui' });</script>
</body>
</html>`);
});

app.use('/api', requireApiKey);
app.use('/api/poli', poliRouter);
app.use('/api/pasien', pasienRouter);
app.use('/api/antrean', antreanRouter);

app.use(notFound);
app.use(errorHandler);

export default app;
