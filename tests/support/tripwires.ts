// Test inputs that have to look like the things the checks catch: banned dashes, local paths,
// credentials in URLs, file URLs and source map comments. They're assembled at run time from
// parts so no tracked file holds one literally, not even in a comment. Keep every such fixture
// in this file.

export const char = (codePoint: number): string => String.fromCodePoint(codePoint);

export const EM_DASH = char(0x2014);
export const EN_DASH = char(0x2013);

// a script URL, the kind of href content must never carry
export const SCRIPT_URL = ['javascript', 'alert(1)'].join(':');
export const MIXED_CASE_SCRIPT_URL = ['JaVaScRiPt', 'alert(1)'].join(':');
// an inline HTML document as an href
export const DATA_HTML_URL = ['data', 'text/html,<b>x</b>'].join(':');

const BACKSLASH = char(0x5c);
const SLASH = '/';

// a one-letter key after a comma holding a regex, as minified script writes it
export const MINIFIED_REGEX_KEY = ['x={b:1,a', '/foo/};'].join(':');
// web addresses whose path starts with a home folder
export const WEB_HOME_URLS = [
  `https://example.com${['', 'home', 'guide'].join(SLASH)}`,
  `https://example.org${['', 'Users', 'list'].join(SLASH)}`,
];

// drive letter, colon, backslash, folder
export const DRIVE_PATH = ['C:', 'x'].join(BACKSLASH);
export const windowsPath = (...parts: string[]): string => parts.join(BACKSLASH);

// local folders as build tools tend to leak them, in every slash style
export const LOCAL_PATHS: Readonly<Record<string, string>> = {
  'drive path': windowsPath('C:', 'Users', 'someone', 'site'),
  'drive path, forward slashes': ['D:', 'work', 'site'].join(SLASH),
  'unix home': ['', 'home', 'someone', 'site'].join(SLASH),
  'mac home': ['', 'Users', 'someone', 'site'].join(SLASH),
  'shell drive mount': ['', 'c', 'Users', 'someone'].join(SLASH),
  'wsl mount': ['', 'mnt', 'c', 'work'].join(SLASH),
  'network share': BACKSLASH.repeat(2) + windowsPath('server', 'share'),
  'profile variable': ['%', 'USERPROFILE', '%'].join(''),
  'app data folder': ['App', 'Data'].join('') + BACKSLASH + 'x',
  'file url': ['file', ':', SLASH.repeat(3), 'srv', SLASH, 'x'].join(''),
  'percent encoded drive path': ['C', '%3A', '%5C', 'Users'].join(''),
};

export const SOURCE_MAP_COMMENT = ['//# source', 'MappingURL=app.js.map'].join('');

// SVG files carrying what an SVG must never ship: active content, outside references, metadata
const svg = (attributes: string, inner: string): string =>
  ['<', 'svg xmlns="http://www.w3.org/2000/svg"', attributes, '>', inner, '</', 'svg>'].join('');
export const HOSTILE_SVGS: Readonly<Record<string, string>> = {
  'a script': svg('', ['<', 'script>go()</', 'script>'].join('')),
  'an event attribute': svg([' on', 'load="go()"'].join(''), ''),
  'an external reference': svg('', ['<', 'image href="https://example.com/x.png"/>'].join('')),
  'a comment': svg('', ['<', '!-- made in x --', '>'].join('')),
  metadata: svg('', ['<', 'metadata>x</', 'metadata>'].join('')),
  'an editor namespace': svg(' xmlns:inkscape="https://example.com/ns"', ''),
  'a script URL link': svg(
    ' xmlns:xlink="http://www.w3.org/1999/xlink"',
    ['<', 'a xlink:href="', SCRIPT_URL, '"/>'].join(''),
  ),
  'a foreign object': svg('', ['<', 'foreignObject><', 'p>x</', 'p></', 'foreignObject>'].join('')),
  'a doctype': ['<', '!DOCTYPE svg>', svg('', '')].join(''),
  'an entity': ['<', '!DOCTYPE svg [<', '!ENTITY x "y">]>', svg('', '')].join(''),
  'a namespaced script': svg(
    ' xmlns:s="http://www.w3.org/2000/svg"',
    ['<', 's:script>go()</', 's:script>'].join(''),
  ),
  'a single-quoted encoded href': svg('', ['<', "a href='&#x6a;avascript:go()'/>"].join('')),
  'an imported stylesheet': svg('', ['<', 'style>@import url(x.css);</', 'style>'].join('')),
  'a character reference in text': svg('', ['<', 'title>a ', '&', 'amp; b</', 'title>'].join('')),
  'a style element': svg('', ['<', 'style>rect{fill:red}</', 'style>'].join('')),
  'a style attribute': svg('', ['<', 'rect st', 'yle="fill:red"/>'].join('')),
  'a src attribute': svg('', ['<', 'rect s', 'rc="x.png"/>'].join('')),
  'an image set': svg('', ['<', 'rect fill="image', '-set(x.png 1x)"/>'].join('')),
  'a CSS escape': svg('', ['<', 'rect fill="u', char(0x5c), '72 l(x.png)"/>'].join('')),
  'another default namespace': ['<', 'svg xmlns="http://www.w3.org/1999/', 'xhtml">', '</', 'svg>'].join(''),
  'a wrong xlink namespace': svg(' xmlns:xlink="https://example.com/ns"', ''),
  'an element off the list': svg('', ['<', 'feImage/>'].join('')),
};

// script URLs hidden behind character references or inside list values
export const HIDDEN_SCRIPT_URLS: Readonly<Record<string, string>> = {
  'a hex reference': ['&#x6a;', 'avascript', ':go()'].join(''),
  'a decimal reference without a semicolon': ['&#106', 'avascript', ':go()'].join(''),
  'a named colon': ['javascript', '&colon;', 'go()'].join(''),
  'a tab inside the scheme': ['java', '&Tab;', 'script:go()'].join(''),
};

// commit message trailers: the attribution kind, and an ordinary one
export const ATTRIBUTION_TRAILER = `${['Co', 'Authored', 'By'].join('-')}: Someone <someone@example.com>`;
export const PLAIN_TRAILER = 'Refs: 42';
export const GENERATED_LINE = `${['Generated', 'with'].join(' ')} some tool`;

// a commit identity with a GitHub noreply address, as "Name <id+login at noreply host>"
export const noreplyIdentity = (name: string, id: number): string =>
  `${name} <${String(id)}+${name.toLowerCase()}${char(0x40)}users.noreply.github.com>`;

// an https URL with a user name and password before the host
export const CREDENTIALS_URL = ['https://u', 'pw@example.com'].join(':');
// an https URL with a user name before the host
export const USER_URL = ['https://user', 'example.com'].join(char(0x40));
