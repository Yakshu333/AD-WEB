/**
 * Concurrent Development Runner
 * Launches both the Backend API/MongoDB server (with --watch) and a dedicated
 * Frontend dev server (with live reload + /api proxy) simultaneously via `npm run dev`.
 */

require('dotenv').config();

const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');
const { spawn, execSync } = require('child_process');

const FRONTEND_DIR = path.join(__dirname, 'frontend');
const INITIAL_BACKEND_PORT = parseInt(process.env.BACKEND_PORT || process.env.PORT, 10) || 3000;
const INITIAL_FRONTEND_PORT = parseInt(process.env.FRONTEND_PORT, 10) || 5173;
const FRONTEND_ONLY = process.argv.includes('--frontend-only');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
};

const ROUTE_ALIASES = {
  '/': '/index.html',
  '/about': '/about.html',
  '/about.html': '/about.html',
  '/brain-demo': '/brain-demo.html',
  '/brain-demo.html': '/brain-demo.html',
  '/login': '/login.html',
  '/signup': '/signup.html',
  '/console': '/console.html',
  '/console.html': '/console.html',
  '/diagnostic': '/console.html',
};

const LIVE_RELOAD_SNIPPET = `
<script>
  (() => {
    try {
      const es = new EventSource('/__dev-reload');
      es.onmessage = (evt) => {
        if (evt.data === 'reload') window.location.reload();
      };
    } catch (_) {}
  })();
</script>
`;

let activeBackendPort = INITIAL_BACKEND_PORT;
let frontendPort = INITIAL_FRONTEND_PORT;
let backendChild = null;
let frontendWatcher = null;
let reloadTimer = null;
let isShuttingDown = false;
const sseClients = new Set();

/** Format and emit prefixed log lines from child or dev servers. */
function logPrefixed(tag, chunk) {
  const lines = String(chunk).split(/\r?\n/);
  for (const line of lines) {
    if (line.trim().length > 0) {
      console.log(`[${tag}] ${line}`);
    }
  }
}

/** Terminate a spawned process and any child processes cleanly across platforms. */
function killProcessTree(child) {
  if (!child || child.killed || !child.pid) return;
  try {
    if (process.platform === 'win32') {
      execSync(`taskkill /PID ${child.pid} /T /F`, { stdio: 'ignore' });
    } else {
      child.kill('SIGTERM');
    }
  } catch (_) {
    // Process may already have exited
  }
}

/** Proxy /api/* HTTP requests from the frontend dev server to the backend server. */
function proxyApiRequest(req, res) {
  const proxyReq = http.request(
    {
      hostname: '127.0.0.1',
      port: activeBackendPort,
      path: req.url,
      method: req.method,
      headers: {
        ...req.headers,
        host: `127.0.0.1:${activeBackendPort}`,
      },
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    }
  );

  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    }
    res.end(
      JSON.stringify({
        detail: `Backend proxy unavailable on port ${activeBackendPort}: ${err.message}`,
      })
    );
  });

  req.pipe(proxyReq);
}

/** Serve static frontend files with live-reload injection on HTML pages. */
function serveFrontendStatic(req, res, pathname) {
  const resolvedPath = ROUTE_ALIASES[pathname] || pathname;
  const safePath = path.normalize(resolvedPath).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(FRONTEND_DIR, safePath);

  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, 'index.html');
  }

  if (!filePath.startsWith(FRONTEND_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('403 Forbidden');
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end(`404 Not Found: ${pathname}`);
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    if (ext === '.html') {
      fs.readFile(filePath, 'utf8', (readErr, html) => {
        if (readErr) {
          res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
          return res.end('Error reading HTML file.');
        }
        const injected = html.includes('</body>')
          ? html.replace('</body>', `${LIVE_RELOAD_SNIPPET}</body>`)
          : html + LIVE_RELOAD_SNIPPET;
        const body = Buffer.from(injected, 'utf8');
        res.writeHead(200, {
          'Content-Type': contentType,
          'Content-Length': body.length,
          'Cache-Control': 'no-store',
        });
        res.end(body);
      });
      return;
    }

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stats.size,
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

const frontendServer = http.createServer((req, res) => {
  const parsedUrl = url.parse(req.url, true);
  const { pathname } = parsedUrl;

  if (pathname === '/__dev-reload') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    res.write(': connected\n\n');
    sseClients.add(res);
    req.on('close', () => sseClients.delete(res));
    return;
  }

  if (pathname.startsWith('/api/')) {
    return proxyApiRequest(req, res);
  }

  serveFrontendStatic(req, res, pathname);
});

/** Broadcast reload notification to connected browser tabs after debounced asset edits. */
function startFrontendWatcher() {
  try {
    frontendWatcher = fs.watch(FRONTEND_DIR, { recursive: true }, (_eventType, filename) => {
      if (!filename) return;
      clearTimeout(reloadTimer);
      reloadTimer = setTimeout(() => {
        console.log(`[FRONTEND] Change detected (${filename}) -> reloading browser clients`);
        for (const client of sseClients) {
          client.write('data: reload\n\n');
        }
      }, 120);
    });
  } catch (err) {
    console.warn(`[FRONTEND] File watcher disabled: ${err.message}`);
  }
}

/** Start the frontend dev server, retrying the next port if occupied. */
function startFrontendServer(port) {
  frontendServer.listen(port, () => {
    console.log(`
  ══════════════════════════════════════════════════════════════════
  🚀 FRONTEND DEV SERVER ONLINE (LIVE RELOAD + /api PROXY)
  ══════════════════════════════════════════════════════════════════
  👉 Frontend URL : http://localhost:${port}/
  🔗 Backend Proxy: http://127.0.0.1:${activeBackendPort}/api/*
  ══════════════════════════════════════════════════════════════════
    `);
    startFrontendWatcher();
  });
}

frontendServer.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.warn(`[FRONTEND] Port ${frontendPort} is in use, trying port ${frontendPort + 1}...`);
    frontendPort += 1;
    setTimeout(() => startFrontendServer(frontendPort), 150);
  } else {
    console.error('[FRONTEND] Server error:', err);
    shutdown(1);
  }
});

/** Spawn the backend Node server with file watching and track its active port. */
function startBackendProcess() {
  backendChild = spawn(process.execPath, ['--watch', 'server.js'], {
    cwd: __dirname,
    env: { ...process.env, PORT: String(INITIAL_BACKEND_PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  backendChild.stdout.on('data', (data) => {
    const text = String(data);
    const portMatch = text.match(/active on (?:\S+:|port )(\d+)/i);
    if (portMatch) {
      activeBackendPort = parseInt(portMatch[1], 10);
    }
    logPrefixed('BACKEND', text);
  });

  backendChild.stderr.on('data', (data) => {
    logPrefixed('BACKEND:ERR', data);
  });

  backendChild.on('exit', (code) => {
    if (!isShuttingDown) {
      console.error(`[BACKEND] Process exited unexpectedly with code ${code ?? 'unknown'}.`);
      shutdown(code || 1);
    }
  });
}

/** Shut down frontend watcher, HTTP server, and backend child process cleanly. */
function shutdown(exitCode = 0) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  clearTimeout(reloadTimer);
  if (frontendWatcher) {
    frontendWatcher.close();
  }
  for (const client of sseClients) {
    client.end();
  }
  sseClients.clear();

  killProcessTree(backendChild);

  frontendServer.close(() => {
    process.exit(exitCode);
  });
  setTimeout(() => process.exit(exitCode), 500).unref();
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

if (!FRONTEND_ONLY) {
  startBackendProcess();
}
startFrontendServer(frontendPort);
