// שרת מקומי לפיתוח בלבד: node serve.mjs → http://localhost:8080
// הדפדפן לא מריץ מודולים (import) מקובץ שנפתח בלחיצה כפולה, ולכן צריך שרת.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { normalize } from 'node:path/posix';

const root = import.meta.dirname;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };

createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (path.includes('..')) { res.writeHead(400).end(); return; }
  try {
    const file = join(root, path.endsWith('/') ? path + 'index.html' : path);
    const body = await readFile(file);
    // no-store: בפיתוח רוצים תמיד את הקוד העדכני, בלי מטמון של הדפדפן
    res.writeHead(200, { 'Content-Type': (types[extname(file)] || 'application/octet-stream') + '; charset=utf-8', 'Cache-Control': 'no-store' }).end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
}).listen(8080, '127.0.0.1', () => console.log('http://localhost:8080'));
