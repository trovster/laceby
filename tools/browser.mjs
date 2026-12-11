// Headless Chrome checks, following Pocket City's render.mjs (no browser extension required).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
export async function openBrowser({ url, width = 1440, height = 900, mobile = false, directory }) {
  const server = net.createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'laceby-render-'));
  const chrome = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(file => fs.existsSync(file));
  if (!chrome) throw Error('Set CHROME to an installed Chrome/Chromium executable.');
  const process_ = spawn(chrome, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--hide-scrollbars', `--window-size=${width},${height}`, 'about:blank'], { stdio: 'ignore' });
  let ws;
  for (let i = 0; i < 100; i++) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = pages.find(p => p.type === 'page');
      if (page) { ws = new WebSocket(page.webSocketDebuggerUrl); break; }
    } catch {}
    await delay(100);
  }
  if (!ws) { process_.kill(); throw Error('Chrome did not start.'); }
  await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
  let next = 0;
  const pending = new Map(), errors = [], requests = [];
  ws.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) { pending.get(message.id)?.(message); pending.delete(message.id); }
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') errors.push(message.params.args.map(a => a.value ?? a.description).join(' '));
    if (message.method === 'Network.requestWillBeSent') requests.push(message.params.request.url);
    if (message.method === 'Fetch.requestPaused' && directory) {
      // Serve the exact dist bytes inside Chrome for production checks, without starting a second Flock server.
      const request = message.params, pathname = decodeURIComponent(new URL(request.request.url).pathname);
      const root = path.resolve(directory), file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
      const exists = file.startsWith(root + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile();
      const bytes = exists ? fs.readFileSync(file) : Buffer.from('Not found');
      const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
        '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.glb': 'model/gltf-binary', '.txt': 'text/plain' }[path.extname(file)] || 'application/octet-stream';
      void send('Fetch.fulfillRequest', { requestId: request.requestId, responseCode: exists ? 200 : 404,
        responseHeaders: [{ name: 'Content-Type', value: mime }, { name: 'Content-Length', value: String(bytes.length) }],
        body: bytes.toString('base64') }).catch(error => errors.push(String(error)));
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++next;
    pending.set(id, result => result.error ? reject(Error(JSON.stringify(result.error))) : resolve(result.result));
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result?.value;
  };
  const waitFor = async (expression, timeout = 30000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) { if (await evaluate(expression)) return; await delay(100); }
    throw Error(`Timed out: ${expression}\n${errors.join('\n')}`);
  };
  const close = async () => {
    try { await send('Browser.close'); } catch {}
    ws.close(); process_.kill();
    await delay(150); fs.rmSync(profile, { recursive: true, force: true });
  };
  await Promise.all([send('Page.enable'), send('Runtime.enable'), send('Network.enable')]);
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
  if (mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  if (directory) await send('Fetch.enable', { patterns: [{ urlPattern: new URL(url).origin + '/*', requestStage: 'Request' }] });
  await send('Page.navigate', { url });
  return { evaluate, send, waitFor, errors, requests, close,
    async shot(file) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const result = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(file, Buffer.from(result.data, 'base64'));
    },
  };
}
