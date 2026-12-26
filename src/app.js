// AccessFix in the browser: a small server that only this computer can reach.
import { execFile } from 'node:child_process';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { compareScans } from './compare.js';
import { readAddress } from './pages.js';
import { renderReport } from './report.js';
import { makePdf, scanSite, SEVERITIES } from './scan.js';
import { renderTasks } from './tasks.js';

const FILES = {
  'report.html': 'text/html; charset=utf-8',
  'report.pdf': 'application/pdf',
  'tasks.md': 'text/markdown; charset=utf-8',
  'scan.json': 'application/json; charset=utf-8',
};
const ID = /^\d{8}-\d{6}-[a-z0-9.-]{1,80}$/;

export async function startApp({ port = 4870, open = true, folder = resolve('accessfix-reports') } = {}) {
  const page = await readFile(new URL('./app.html', import.meta.url));
  await mkdir(folder, { recursive: true });
  let job = null;

  async function run(input) {
    const lines = job.lines;
    const result = await scanSite(input.url, { maxPages: input.pages, include: input.include, log: (line) => lines.push(line) });
    const last = await lastScan(folder, result.site);
    const comparison = last && compareScans(last, result);
    const html = renderReport(result, { brand: input.brand, contact: input.contact, comparison });
    const stamp = result.scannedAt.replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
    const id = `${stamp}-${new URL(result.site).host.replace(/[^a-z0-9.-]/g, '-').slice(0, 80)}`;
    const target = join(folder, id);
    await mkdir(target, { recursive: true });
    lines.push('Writing the report');
    await writeFile(join(target, 'report.html'), html);
    await writeFile(join(target, 'tasks.md'), renderTasks(result));
    await writeFile(join(target, 'report.pdf'), await makePdf(html));
    // Written last: a folder with this file is a finished scan.
    await writeFile(join(target, 'scan.json'), JSON.stringify({ ...result, problems: result.problems.map(({ screenshot, ...rest }) => rest) }));
    return { ...summarise(id, result), before: comparison?.pages ? comparison.before : null };
  }

  const server = createServer(async (req, res) => {
    const send = (status, body, headers = {}) => {
      const json = !Buffer.isBuffer(body);
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers });
      res.end(json ? JSON.stringify(body) : body);
    };
    try {
      // Other websites open in the same browser must not be able to use this server.
      const { port: own } = server.address();
      const hosts = [`localhost:${own}`, `127.0.0.1:${own}`];
      if (!hosts.includes(req.headers.host)) return send(403, { error: 'Not allowed.' });
      const { pathname } = new URL(req.url, 'http://localhost');

      if (req.method === 'POST' && pathname === '/api/scan') {
        if (!hosts.some((host) => req.headers.origin === `http://${host}`)) return send(403, { error: 'Not allowed.' });
        if (job?.state === 'running') return send(409, { error: 'A scan is already running. Wait for it to finish.' });
        const input = readInput(await readBody(req));
        if (input.error) return send(400, input);
        if (job?.state === 'running') return send(409, { error: 'A scan is already running. Wait for it to finish.' });
        const current = { state: 'running', lines: [] };
        job = current;
        run(input).then(
          (summary) => Object.assign(current, { state: 'done', summary }),
          (error) => Object.assign(current, { state: 'failed', error: error.message.split('\n')[0] }),
        );
        return send(202, { state: 'running' });
      }
      if (req.method !== 'GET') return send(405, { error: 'Not allowed.' });
      if (pathname === '/') return send(200, page, { 'content-type': 'text/html; charset=utf-8' });
      if (pathname === '/api/scan') return send(200, job ?? { state: 'idle' });
      if (pathname === '/api/history') return send(200, await history(folder));
      const [, root, id, file] = pathname.split('/');
      if (root === 'reports' && ID.test(id) && Object.hasOwn(FILES, file)) {
        const headers = { 'content-type': FILES[file], 'content-security-policy': "default-src 'none'; img-src data:; style-src 'unsafe-inline'" };
        if (file === 'tasks.md' || file === 'scan.json') headers['content-disposition'] = `attachment; filename="${id}-${file}"`;
        return send(200, await readFile(join(folder, id, file)), headers);
      }
      return send(404, { error: 'Not found.' });
    } catch (error) {
      return send(error.code === 'ENOENT' ? 404 : 500, { error: error.code === 'ENOENT' ? 'Not found.' : 'Something went wrong.' });
    }
  });
  await new Promise((ok, fail) => server.once('error', fail).listen(port, '127.0.0.1', ok));
  const url = `http://localhost:${server.address().port}`;
  if (open) openBrowser(url);
  return { url, close: () => server.close() };
}

async function readBody(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 10_000) return null;
  }
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

function readInput(body) {
  const text = (value) => (typeof value === 'string' ? value.trim().slice(0, 200) : '');
  const address = text(body?.url);
  let url;
  try {
    url = readAddress(address);
  } catch {
    return { error: 'Type a website address, such as example.com.' };
  }
  const pages = Number(body.pages);
  if (!Number.isInteger(pages) || pages < 1 || pages > 100) return { error: 'Choose between 1 and 100 pages.' };
  return { url, pages, include: text(body.include).split(/[\s,]+/).filter(Boolean), brand: text(body.brand), contact: text(body.contact) };
}

const summarise = (id, scan) => ({
  id, site: new URL(scan.site).host, scannedAt: scan.scannedAt,
  pages: scan.pages.filter((p) => !p.error).length,
  failed: scan.pages.filter((p) => p.error).map((p) => p.error),
  problems: scan.problems.length,
  places: scan.problems.reduce((n, p) => n + p.places.length, 0),
  levels: SEVERITIES.map((level) => scan.problems.filter((p) => p.severity === level).length),
});

async function readScans(folder) {
  const names = (await readdir(folder)).filter((name) => ID.test(name)).sort().reverse().slice(0, 200);
  const scans = await Promise.all(names.map(async (id) => {
    try {
      return { id, scan: JSON.parse(await readFile(join(folder, id, 'scan.json'), 'utf8')) };
    } catch {
      return null; // Unfinished or damaged.
    }
  }));
  return scans.filter(Boolean);
}

const history = async (folder) => (await readScans(folder)).map(({ id, scan }) => summarise(id, scan));

async function lastScan(folder, site) {
  return (await readScans(folder)).find(({ scan }) => scan.site === site && scan.pages.some((p) => !p.error))?.scan;
}

function openBrowser(url) {
  const [command, args] = { win32: ['cmd', ['/c', 'start', '', url]], darwin: ['open', [url]] }[process.platform] ?? ['xdg-open', [url]];
  execFile(command, args, () => {}); // If it cannot open, the address is printed anyway.
}
