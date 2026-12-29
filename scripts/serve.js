import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT || 4173);
const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp'
};
const allowedTopLevel = new Set([
  'index.html', 'login.html', 'register.html', 'forgot-password.html',
  'reset-password.html', 'dashboard.html', 'chat.html', 'mood.html',
  'articles.html', 'article-detail.html', 'counseling.html', 'profile.html',
  'admin', 'css', 'js', 'assets'
]);

createServer((request, response) => {
  if (!['GET', 'HEAD'].includes(request.method || '')) {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url || '/', 'http://localhost').pathname);
  } catch {
    response.writeHead(400).end('Invalid URL');
    return;
  }
  const relative = pathname === '/' ? 'index.html' : pathname.replace(/^[/\\]+/, '');
  const firstSegment = relative.split(/[\\/]/)[0];
  if (!allowedTopLevel.has(firstSegment) || firstSegment.startsWith('.')) {
    response.writeHead(404).end('Not found');
    return;
  }
  const file = path.resolve(root, relative);
  if (!file.startsWith(`${root}${path.sep}`)) {
    response.writeHead(404).end('Not found');
    return;
  }
  let stat;
  try {
    stat = statSync(file);
    if (!stat.isFile() || !mimeTypes[path.extname(file).toLowerCase()]) throw new Error('Not a static asset');
  } catch {
    response.writeHead(404).end('Not found');
    return;
  }
  response.writeHead(200, {
    'Content-Type': mimeTypes[path.extname(file).toLowerCase()],
    'Content-Length': stat.size,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Content-Security-Policy': "default-src 'self'; script-src 'self' https://esm.sh; connect-src 'self' https://*.supabase.co https://esm.sh; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https://*.supabase.co; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
  });
  if (request.method === 'HEAD') return response.end();
  createReadStream(file).pipe(response);
}).listen(port, '127.0.0.1', () => {
  console.log(`Mindful Space static app: http://localhost:${port}`);
  console.log('This server only serves files; Supabase provides authentication and data APIs.');
});
