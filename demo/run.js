// Scans the broken demo shop, then the repaired one, and writes a report that shows the progress.
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { compareScans } from '../src/compare.js';
import { renderReport } from '../src/report.js';
import { makePdf, scanSite } from '../src/scan.js';
import { renderTasks } from '../src/tasks.js';
import { serve } from './serve.js';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
await mkdir(here('reports'), { recursive: true });
let earlier;
for (const version of ['before', 'after']) {
  const site = await serve(here(version), 4880);
  const result = await scanSite(site.url);
  site.close();
  const html = renderReport(result, { brand: 'AccessFix demo', comparison: earlier && compareScans(earlier, result) });
  await writeFile(here(`reports/${version}.html`), html);
  await writeFile(here(`reports/${version}.pdf`), await makePdf(html));
  await writeFile(here(`reports/${version}-tasks.md`), renderTasks(result));
  earlier = result;
  const places = result.problems.reduce((n, p) => n + p.places.length, 0);
  console.log(`${version}: ${result.problems.length} kinds of problem, ${places} places, ${result.pages.length} pages`);
}
console.log('Reports are in demo/reports/');
