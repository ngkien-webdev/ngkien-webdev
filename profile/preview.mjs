import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const port = Number(process.env.PROFILE_PREVIEW_PORT ?? 4317);

function page(readme) {
  const cards = readme.replace(/<!--[\s\S]*?-->/gu, '');
  const display = (theme) => cards.replace(/media="\(prefers-color-scheme: (light|dark)\)"/gu,
    (_, mode) => `media="${theme === mode ? 'all' : 'not all'}"`);
  return `<!doctype html>
<html lang="vi">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>GitHub README preview</title>
<style>
:root{font-family:system-ui,sans-serif;color:#0f2a45;background:#e5f0fa}
*{box-sizing:border-box}
body{margin:0}
h1{font-size:clamp(20px,3vw,28px);margin:20px auto 3px;text-align:center}
nav{display:flex;justify-content:center;gap:16px;margin:10px 0 22px}
nav a{font-weight:650;color:#125684;text-underline-offset:4px}
main{display:grid;grid-template-columns:repeat(2,minmax(0,896px));gap:20px;justify-content:center;padding:0 12px 28px}
section{border-radius:12px;border:1px solid #bccfe1;display:flex;flex-direction:column;padding:16px;background:white;min-width:0}
section.dark{border-color:#3d5a79;background:#0d1117;color:#e6edf3}
h2{max-width:860px;width:100%;margin:0 auto 13px;font-size:15px}
.readme{width:100%;max-width:860px;margin:0 auto}
.readme p{margin:0 0 11px;line-height:0}
.readme p:last-child{margin-bottom:0}
.readme img{max-width:100%;height:auto;vertical-align:middle}
@media(max-width:1200px){main{grid-template-columns:minmax(0,896px)}}
</style>
<header><h1>Xem trước GitHub README</h1><nav><a href="#light">Giao diện sáng</a><a href="#dark">Giao diện tối</a></nav></header>
<main>
<section id="light"><h2>Giao diện sáng</h2><div class="readme">${display('light')}</div></section>
<section id="dark" class="dark"><h2>Giao diện tối</h2><div class="readme">${display('dark')}</div></section>
</main>
</html>`;
}

const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  try {
    if (path === '/') {
      const readme = await readFile(new URL('README.md', root), 'utf8');
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      response.end(page(readme));
    } else if (/^\/profile\/cards\/[a-z0-9-]+\.svg$/u.test(path)) {
      const asset = await readFile(new URL(path.slice(1), root));
      response.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
      response.end(asset);
    } else {
      response.writeHead(404).end('Not found');
    }
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 500).end('Preview file unavailable. Run npm run render first.');
  }
});

server.listen(port, '127.0.0.1', () => console.log(`Preview: http://127.0.0.1:${port}/`));
