#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { compareScans } from './compare.js';
import { readAddress } from './pages.js';
import { renderReport } from './report.js';
import { makePdf, scanSite, SEVERITIES } from './scan.js';
import { renderTasks } from './tasks.js';

const HELP = `accessfix <url> [options]     scan a site
accessfix app                 open AccessFix in your browser

  --pages <n>       how many pages to scan (default 5)
  --include <path>  also scan this page, for example /cart (can be repeated)
  --out <name>      report file name, without extension (default accessfix-report)
  --brand <name>    your business name, shown on the report
  --contact <text>  your email or link, shown on the report
  --compare <file>  JSON file of an earlier scan, to show what was fixed
  --pdf             also write the report as a PDF
  --fail-on <level> exit with code 1 if a problem this serious is found:
                    critical, serious, moderate or minor (useful in CI)
  --port <n>        port for the app (default 4870)
  --no-open         start the app without opening the browser
  --help            show this text

Scan sites you own or have been asked to check.`;

function usageError(message) {
  console.error(`${message}\n\n${HELP}`);
  process.exit(2);
}

let args;
try {
  args = parseArgs({
    allowPositionals: true,
    options: {
      pages: { type: 'string', default: '5' },
      out: { type: 'string', default: 'accessfix-report' },
      brand: { type: 'string' },
      contact: { type: 'string' },
      include: { type: 'string', multiple: true },
      compare: { type: 'string' },
      pdf: { type: 'boolean' },
      port: { type: 'string', default: '4870' },
      'no-open': { type: 'boolean' },
      'fail-on': { type: 'string' },
      help: { type: 'boolean' },
    },
  });
} catch (error) {
  usageError(error.message);
}

const { values, positionals } = args;
if (values.help) {
  console.log(HELP);
  process.exit(0);
}
if (positionals[0] === 'app') {
  const { startApp } = await import('./app.js');
  await startApp({ port: Number(values.port), open: !values['no-open'] }).then(
    (app) => console.log(`AccessFix is running at ${app.url}\nPress Ctrl+C to stop.`),
    (error) => usageError(error.code === 'EADDRINUSE' ? `Port ${values.port} is in use. Is AccessFix already running? Try --port 4871.` : error.message),
  );
} else {
  await scan();
}

async function scan() {
  if (positionals.length !== 1) usageError('Give one website address to scan.');

  const maxPages = Number(values.pages);
  if (!Number.isInteger(maxPages) || maxPages < 1) usageError('--pages must be a whole number, 1 or more.');
  const failOn = values['fail-on'];
  if (failOn && !SEVERITIES.includes(failOn)) usageError(`--fail-on must be one of: ${SEVERITIES.join(', ')}.`);

  const input = positionals[0];
  let url;
  let earlier;
  try {
    url = readAddress(input);
  } catch {
    usageError(`"${input}" is not a website address.`);
  }
  if (values.compare) {
    try {
      earlier = JSON.parse(await readFile(values.compare, 'utf8'));
      compareScans(earlier, { pages: [], problems: [] });
    } catch (error) {
      usageError(`Could not use ${values.compare}: ${error.message}`);
    }
  }

  try {
    const result = await scanSite(url, { maxPages, include: values.include, log: (line) => console.log(line) });
    const comparison = earlier && compareScans(earlier, result);
    const html = renderReport(result, { brand: values.brand, contact: values.contact, comparison });
    await writeFile(`${values.out}.html`, html);
    await writeFile(`${values.out}-tasks.md`, renderTasks(result));
    if (values.pdf) await writeFile(`${values.out}.pdf`, await makePdf(html));
    const data = { ...result, problems: result.problems.map(({ screenshot, ...rest }) => rest) };
    await writeFile(`${values.out}.json`, JSON.stringify(data, null, 2));

    const scanned = result.pages.filter((page) => !page.error).length;
    if (scanned === 0) {
      console.error('\nNo page could be scanned, so this is not a clean result. The report lists the reasons.');
      process.exit(2);
    }
    console.log(`\n${result.problems.length} problems on ${scanned} scanned page(s)`);
    for (const level of SEVERITIES) {
      const count = result.problems.filter((p) => p.severity === level).length;
      if (count) console.log(`  ${level}: ${count}`);
    }
    if (comparison?.pages) console.log(`\nEarlier scan: ${comparison.before} places. Now: ${comparison.after}.`);
    console.log(`\nReport:         ${values.out}.html${values.pdf ? ` and ${values.out}.pdf` : ''}\nDeveloper list: ${values.out}-tasks.md\nData:           ${values.out}.json`);
    if (failOn) {
      const limit = SEVERITIES.indexOf(failOn);
      if (result.problems.some((p) => SEVERITIES.indexOf(p.severity) <= limit)) process.exitCode = 1;
    }
  } catch (error) {
    console.error(`Scan failed: ${error.message}`);
    process.exitCode = 2;
  }
}
