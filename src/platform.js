// What the site is built with, so the report can say where to make the change.
const PLATFORMS = {
  Shopify: 'Theme code is under Online Store > Themes > Edit code. Product image descriptions are on each product: click the image and choose "Add alt text".',
  WooCommerce: 'Make code changes in a child theme so an update does not undo them. Image descriptions are in Media > Library, in the Alternative Text box.',
  WordPress: 'Make code changes in a child theme so an update does not undo them. Image descriptions are in Media > Library, in the Alternative Text box.',
  Wix: '', Squarespace: '', BigCommerce: '', Webflow: '', 'Next.js': '',
};
// Add-on widgets that promise accessibility by adding a script on top of the page.
const WIDGETS = {
  accessiBe: 'acsbapp|accessibe\\.com',
  UserWay: 'userway\\.org',
  AudioEye: 'audioeye\\.com',
  EqualWeb: 'equalweb\\.com',
  'All in One Accessibility': 'skynettechnologies\\.com',
};

export async function detectPlatform(page) {
  const { name, widget } = await page.evaluate((widgets) => {
    const urls = [...document.querySelectorAll('script[src],link[href]')].map((el) => el.src || el.href).join(' ');
    const generator = document.querySelector('meta[name="generator"]')?.content ?? '';
    const has = (pattern) => new RegExp(pattern, 'i').test(`${urls} ${generator}`);
    let name = null;
    if (window.Shopify || has('cdn\\.shopify\\.com|/cdn/shop/')) name = 'Shopify';
    else if (has('woocommerce')) name = 'WooCommerce';
    else if (has('/wp-content/|/wp-includes/|wordpress')) name = 'WordPress';
    else if (has('wixstatic\\.com|parastorage\\.com|wix\\.com')) name = 'Wix';
    else if (has('squarespace')) name = 'Squarespace';
    else if (has('bigcommerce')) name = 'BigCommerce';
    else if (has('webflow|website-files\\.com')) name = 'Webflow';
    else if (has('/_next/static/')) name = 'Next.js';
    const widget = Object.keys(widgets).find((key) => new RegExp(widgets[key], 'i').test(urls)) ?? null;
    return { name, widget };
  }, WIDGETS);
  return { name, tip: PLATFORMS[name] || null, widget };
}
