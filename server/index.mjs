// Local server: the API plus the built frontend. On Vercel, api/index.mjs serves the API
// and the frontend is served as static files.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { app } from './app.mjs';

const builtFrontend = fileURLToPath(new URL('../dist', import.meta.url));
if (existsSync(join(builtFrontend, 'index.html'))) {
  app.use(express.static(builtFrontend));
  app.use((request, response, next) => {
    if (request.method === 'GET' && request.accepts('html')) response.sendFile(join(builtFrontend, 'index.html'));
    else next();
  });
} else {
  app.get('/', (_request, response) => response.status(503).send('Run npm run build, then restart the server.'));
}

const port = Number(process.env.PORT ?? 4318);
const host = process.env.HOST || '127.0.0.1';
const server = app.listen(port, host, (error) => {
  if (error) {
    console.error(`Could not start the server (${error.code ?? error.name})`);
    process.exitCode = 1;
    return;
  }
  console.log(`Billnote listening on http://${host}:${server.address().port}`);
});
