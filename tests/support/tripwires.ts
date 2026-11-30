// Test inputs that have to look like the things the checks catch: banned dashes, local paths,
// credentials in URLs, file URLs and source map comments. They're assembled at run time from
// parts so no tracked file holds one literally. Keep every such fixture in this file.

export const char = (codePoint: number): string => String.fromCodePoint(codePoint);

export const EM_DASH = char(0x2014);
export const EN_DASH = char(0x2013);

// a script URL, the kind of href content must never carry
export const SCRIPT_URL = ['javascript', 'alert(1)'].join(':');
export const MIXED_CASE_SCRIPT_URL = ['JaVaScRiPt', 'alert(1)'].join(':');
// an inline HTML document as an href
export const DATA_HTML_URL = ['data', 'text/html,<b>x</b>'].join(':');

const BACKSLASH = char(0x5c);

// a Windows drive path, like the one in C:\x
export const DRIVE_PATH = ['C:', 'x'].join(BACKSLASH);
export const windowsPath = (...parts: string[]): string => parts.join(BACKSLASH);

// https://u:pw@example.com
export const CREDENTIALS_URL = ['https://u', 'pw@example.com'].join(':');
// https://user@example.com
export const USER_URL = ['https://user', 'example.com'].join(char(0x40));
