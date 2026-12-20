// Seva ya majaribio kwenye kompyuta yako: npm run dev -> http://localhost:3000
import http from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';

if (existsSync('.env')) process.loadEnvFile('.env');
const { default: rpc } = await import('../api/rpc.js');
const root = join(import.meta.dirname, '../public');
const headers = JSON.parse(readFileSync(join(import.meta.dirname, '../vercel.json'))).headers[0].headers;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2' };

http.createServer(async (req, res) => {
  headers.forEach((h) => res.setHeader(h.key, h.value));
  const path = normalize(new URL(req.url, 'http://x').pathname);
  if (path === '/api/rpc') {
    let raw = '';
    for await (const c of req) raw += c;
    Object.defineProperty(req, 'body', { get: () => JSON.parse(raw) });
    return rpc(req, res);
  }
  const file = join(root, path === '/' ? 'index.html' : path);
  if (!file.startsWith(root) || !existsSync(file) || !extname(file)) { res.statusCode = 404; return res.end('404'); }
  res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream');
  res.end(readFileSync(file));
}).listen(process.env.PORT || 3000, () => console.log('http://localhost:' + (process.env.PORT || 3000)));
