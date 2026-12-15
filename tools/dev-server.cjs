// Dependency-free loopback server. --test replaces Firebase with an isolated local fake.
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const testMode = process.argv.includes('--test');
const portArgument = process.argv.indexOf('--port');
const port = Number(portArgument >= 0 ? process.argv[portArgument + 1] : process.env.CINEMAQUIZ_PORT || 8000);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const allowed = new Set(['index.html', 'app.js', 'admin-access.js', 'quiz-permissions.js', 'video-engine.js', 'styles.css']);
if (testMode) allowed.add('tests/local-firebase.js');
http.createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url, 'http://127.0.0.1').pathname;
    const name = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
    if (!allowed.has(name)) { response.writeHead(404); response.end(); return; }
    let data = await fs.readFile(path.join(root, name));
    if (testMode && name === 'index.html') {
      let html = data.toString('utf8');
      html = html.replace(/<script src="https:[^"]+" defer><\/script>/g, '');
      html = html.replace(/<link[^>]+(?:fonts\.googleapis|fonts\.gstatic)[^>]*>/g, '');
      html = html.replace(/<script>\s*window\.KVIZ_FIREBASE_CONFIG[\s\S]*?<\/script>/, '<script>window.KVIZ_FIREBASE_CONFIG={projectId:"cinemaquiz-local-test",apiKey:"local-test-key",authDomain:"localhost",appId:"local-test"};</script><script src="tests/local-firebase.js"></script>');
      html = html.replace('<body>', '<body><div class="local-test-banner" style="padding:8px;text-align:center;background:#e8c477;color:#241619">ЛОКАЛЬНЫЙ ТЕСТ · Firebase не используется · данные сохраняются только в браузере</div>');
      response.setHeader('Content-Security-Policy', "default-src 'self' blob: data:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; media-src 'self' blob:; img-src 'self' data: blob:");
      data = Buffer.from(html);
    }
    response.writeHead(200, { 'Content-Type': types[path.extname(name)] || 'text/plain', 'Cache-Control': 'no-store' });
    response.end(data);
  } catch { response.writeHead(500); response.end('Local server error'); }
}).listen(port, '127.0.0.1', () => console.log(`CinemaQuiz ${testMode ? 'ISOLATED TEST' : 'local'} http://127.0.0.1:${port}`));
