// Plain-English explanation and fix for the problems seen most often.
// Rules without an entry fall back to axe-core's own text and link.
export const GUIDES = {
  'image-alt': {
    title: 'Images have no description',
    impact: 'A blind customer hears "image" or a file name, and cannot tell what the picture or product is.',
    fix: 'Describe the image in the alt text. If it is only decoration, use an empty alt.',
    code: '<img src="candle.jpg" alt="Amber glass candle with a wooden lid">\n<img src="divider.svg" alt="">',
  },
  'color-contrast': {
    title: 'Text is too faint to read',
    impact: 'People with low vision, and anyone on a phone in sunlight, struggle to read this text.',
    fix: 'Darken the text or lighten the background. Normal text needs 4.5:1, large text 3:1.',
    code: '/* before: 2.8:1 on white */ color: #999;\n/* after:  7.0:1 on white */ color: #595959;',
  },
  label: {
    title: 'Form fields have no label',
    impact: 'A screen reader says "edit text" and nothing else, so the customer does not know what to type.',
    fix: 'Give each field a visible label. A placeholder is not a label.',
    code: '<label for="email">Email address</label>\n<input id="email" type="email" autocomplete="email">',
  },
  'select-name': {
    title: 'Dropdown has no label',
    impact: 'A screen reader reads the current choice but not what is being chosen, such as size or color.',
    fix: 'Connect a label to the dropdown.',
    code: '<label for="size">Size</label>\n<select id="size">...</select>',
  },
  'button-name': {
    title: 'Buttons have no name',
    impact: 'Icon buttons such as cart, search or menu are announced only as "button".',
    fix: 'Put text in the button, or name it with aria-label.',
    code: '<button aria-label="Open cart"><svg aria-hidden="true">...</svg></button>',
  },
  'link-name': {
    title: 'Links have no text',
    impact: 'A screen reader says "link" with no hint of where it goes.',
    fix: 'Put text in the link, or name it with aria-label.',
    code: '<a href="/cart" aria-label="View cart"><svg aria-hidden="true">...</svg></a>',
  },
  'html-has-lang': {
    title: 'Page language is not set',
    impact: 'A screen reader may read the page with the wrong accent and pronunciation.',
    fix: 'Set the language on the html tag.',
    code: '<html lang="en">',
  },
  'document-title': {
    title: 'Page has no title',
    impact: 'Screen reader users cannot tell this tab from any other.',
    fix: 'Add a short, unique title to each page.',
    code: '<title>Soy candles | Your store</title>',
  },
  'meta-viewport': {
    title: 'Zooming is switched off',
    impact: 'People who need larger text cannot pinch to zoom on a phone.',
    fix: 'Remove user-scalable=no and maximum-scale.',
    code: '<meta name="viewport" content="width=device-width, initial-scale=1">',
  },
  'link-in-text-block': {
    title: 'Links look like ordinary text',
    impact: 'People who cannot tell the colors apart do not see that there is a link.',
    fix: 'Underline links inside paragraphs.',
    code: 'p a { text-decoration: underline; }',
  },
  'target-size': {
    title: 'Buttons or links are too small to tap',
    impact: 'People with shaky hands or large fingers press the wrong thing.',
    fix: 'Make each target at least 24 by 24 pixels, or leave more space around it.',
    code: '.icon-button { min-width: 44px; min-height: 44px; }',
  },
  'frame-title': {
    title: 'Embedded content has no title',
    impact: 'A screen reader announces "frame" without saying if it is a map, video or form.',
    fix: 'Add a title to the iframe.',
    code: '<iframe src="..." title="Map to our store"></iframe>',
  },
  'keyboard-trap': {
    title: 'The Tab key gets stuck',
    impact: 'Someone who cannot use a mouse cannot get past this point.',
    fix: 'Find the script that catches the Tab key here and let the key through. A dialog may hold focus, but Escape must close it.',
    code: "if (event.key === 'Escape') closeDialog();",
  },
  'mouse-only': {
    title: 'Controls work only with a mouse',
    impact: 'Someone using a keyboard or screen reader cannot reach or press this at all.',
    fix: 'Use a real button for actions and a real link for navigation.',
    code: '<!-- before --> <div onclick="addToCart()">Add to cart</div>\n<!-- after -->  <button type="button" onclick="addToCart()">Add to cart</button>',
  },
  'focus-not-visible': {
    title: 'Keyboard users cannot see where they are',
    impact: 'Nothing on screen changes when this item is selected with the Tab key.',
    fix: 'Do not remove the outline. Give it a clear style instead.',
    code: ':focus-visible { outline: 3px solid #1a4fd6; outline-offset: 2px; }',
  },
  reflow: {
    title: 'The page scrolls sideways on small screens',
    impact: 'People who zoom in to 400% must scroll left and right to read each line.',
    fix: 'Find the element with a fixed width and let it shrink.',
    code: '.banner { width: 100%; max-width: 1200px; }\nimg { max-width: 100%; height: auto; }',
  },
  'label-content-name-mismatch': {
    title: 'The spoken name differs from the visible text',
    impact: 'Someone using voice control says the words they see, and nothing happens.',
    fix: 'Start the aria-label with the visible text, or remove the aria-label.',
    code: '<button aria-label="Menu, open navigation">Menu</button>',
  },
  'aria-hidden-focus': {
    title: 'Hidden items can still be reached',
    impact: 'Keyboard focus lands on something a screen reader has been told to ignore, so it goes silent.',
    fix: 'Take hidden content out of the Tab order as well.',
    code: '<div class="menu" inert>...</div>',
  },
  'nested-interactive': {
    title: 'A control sits inside another control',
    impact: 'A screen reader announces only the outer one, so the inner one is lost.',
    fix: 'Place the controls side by side instead of one inside the other.',
    code: '<a href="/candle">Cedar candle</a>\n<button>Add to wishlist</button>',
  },
  list: {
    title: 'Lists are built the wrong way',
    impact: 'A screen reader cannot say how many items there are or where the list ends.',
    fix: 'Keep only li elements directly inside ul or ol.',
    code: '<ul>\n  <li><a href="/new">New in</a></li>\n</ul>',
  },
  'scrollable-region-focusable': {
    title: 'A scrolling box cannot be reached by keyboard',
    impact: 'Someone without a mouse cannot see the rest of its content.',
    fix: 'Let the box take focus and give it a name.',
    code: '<div tabindex="0" role="region" aria-label="Size chart">...</div>',
  },
};

// For the "worth a look" list, where a person has to decide.
export const ADVICE = {
  'alt-quality': { title: 'Image descriptions that say very little', text: 'Say what is in the picture, as you would to someone on the phone.' },
  'vague-link': { title: 'Links that do not say where they go', text: 'Screen reader users often jump from link to link. "Read our returns policy" works on its own; "read more" does not.' },
  'placeholder-label': { title: 'Fields where the hint is the only label', text: 'Add a visible label, so people who lose track can still see what the field is for.' },
  autoplay: { title: 'Video or sound that starts by itself', text: 'Anything that moves for more than five seconds needs a pause button. Sound needs a way to stop it.' },
  'text-spacing': { title: 'Text that may be cut off', text: 'With wider letter and line spacing, which some readers need, this text no longer fits its box. Use min-height in place of a fixed height.' },
};
