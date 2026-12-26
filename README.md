# AccessFix

Scan a website for accessibility problems and get a report that a shop owner can read and a developer can act on.

![Part of a report](docs/report.png)

Most checkers list rule names. AccessFix says what each problem does to a real customer, shows a picture of it, gives the fix, and proves the progress when you scan again.

## Start

You need [Node.js](https://nodejs.org) 20 or newer.

```sh
git clone https://github.com/mzeeshanraza/accessfix.git
cd accessfix
npm install
npx playwright install chromium
npm start
```

AccessFix opens in your browser. Type a website address and press Scan. Everything stays on your computer, in the `accessfix-reports` folder.

![The app after a scan](docs/app.png)

## What you get

- **A report** as a web page and a PDF, with your business name on it.
- **A developer list** in Markdown, with one checkbox per edit. It also works as input for a coding assistant.
- **Exact colors.** For text that is too faint, the closest shade of the same color that passes.
- **Fewer edits.** Places that share the same code are grouped, so 40 problems may turn out to be 3 changes.
- **Proof of progress.** Scan the same site again and the report shows what was fixed, what is left and what is new.

## What it checks

- The WCAG 2.2 A and AA rules in [axe-core](https://github.com/dequelabs/axe-core), on a computer and on a phone screen.
- Closed menus and panels, which it opens one at a time.
- Keyboard use, by pressing Tab through the page: focus that cannot be seen, focus that gets stuck, and controls that only work with a mouse.
- Sideways scrolling at 320 pixels wide, and text that is cut off when spacing is increased.
- Weak image descriptions, "read more" links and hint-only fields. These are listed apart, because a person has to judge them.

It reads the sitemap and picks different kinds of page, so 5 pages means 5 templates and not 5 similar products. It also recognizes Shopify, WordPress, WooCommerce and a few others.

## Command line

```sh
node src/cli.js example.com --pages 10 --pdf
```

| Option | What it does |
|---|---|
| `--pages 20` | Scan up to 20 pages. The default is 5. |
| `--include /cart` | Also scan this page. Can be repeated. |
| `--compare old.json` | Show what changed since an earlier scan. |
| `--pdf` | Also write a PDF. |
| `--out my-shop` | Name the report files. |
| `--brand "Your Studio"` | Show your business name on the report. |
| `--contact you@example.com` | Show how to reach you. |
| `--fail-on serious` | Exit with code 1 if a serious or critical problem is found, for CI. |

Exit code 2 means the scan itself did not work.

## What it cannot do

Automatic checks find only part of the problems. A clean report does not mean a site is accessible or meets the ADA or any other law. Each report lists what a person still has to check by hand.

It does not sign in or fill in forms. The only buttons it presses are ones marked as open/close switches, and it skips links that look like they sign out or change a cart. The keyboard check stops after 80 presses of Tab. Sites with a bot check are reported as not scanned. The number of edits is an estimate.

Scan sites you own or have been asked to check.

## Try the demo

```sh
npm run demo
```

This scans a made-up candle shop, first broken and then repaired, and writes both reports to `demo/reports/`.

## Contributing

Run `npm test` before you send a change. The easiest way to help is to add a plain-English entry to `src/guides.js` for a rule that does not have one.

## License

MIT. axe-core is a dependency under MPL-2.0.
