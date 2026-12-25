// Local development server. Runs the exact same Worker module on Node, with the
// in-memory KV shim, so tests and the eval script exercise production code.

import http from 'node:http';
import fs from 'node:fs';
import worker from './src/index.js';
import { MemoryKV } from './src/store.js';

function readSecret(path) {
  try {
    return fs.readFileSync(path, 'utf8').trim();
  } catch {
    return undefined;
  }
}

const env = {
  TWIGGY_KV: new MemoryKV(),
  TOKEN_SECRET: process.env.TOKEN_SECRET || 'local-dev-secret-do-not-use-in-production',
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || readSecret('/home/sandbox/.vault/gemini-api-key-3-d8c8b8/password'),
  GROQ_API_KEY: process.env.GROQ_API_KEY || readSecret('/home/sandbox/.vault/groq-api-key-3-d5fc5b/password'),
};

const port = Number(process.env.PORT || 8787);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const request = new Request(url, {
    method: req.method,
    headers: req.headers,
    body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
  });
  try {
    const response = await worker.fetch(request, env, { waitUntil() {} });
    const headers = Object.fromEntries(response.headers);
    res.writeHead(response.status, headers);
    if (response.body) {
      for await (const chunk of response.body) res.write(chunk);
    }
    res.end();
  } catch (err) {
    res.writeHead(500, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: String(err && err.stack ? err.stack : err) }));
  }
});

server.listen(port, () => {
  console.log(`Twiggy Genie local server on http://localhost:${port}`);
  console.log(`  MCP endpoint: http://localhost:${port}/mcp`);
  console.log(`  Gemini key: ${env.GEMINI_API_KEY ? 'present' : 'missing (agent will use the deterministic planner)'}`);
});
