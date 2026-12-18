// Linkul de recenzie Google (BUG-04): doar https://, max 500 caractere, doar formatele de link
// Google de mai jos. Același tipar ca verificarea din baza de date (migrarea 011,
// businesses_google_url_allowlist); orice schimbare se face în AMBELE locuri (și în teste).
//
// Acceptă:
//   g.page/r/<id>[/review]            g.page/<nume>/review
//   search.google.com/local/writereview?placeid=…
//   maps.app.goo.gl/<id>              goo.gl/maps/<id>
//   g.co/kgs/<id>                     (linkul „Distribuie” din panoul Google al afacerii)
//   [www.|maps.]google.<tld>/maps…    maps.google.<tld>/?cid=…
// <tld> = doar lista GOOGLE_TLDS (nu orice „xx.yy”: google.biz.ng, google.xyz.ab sunt respinse).
// Respinge: http:, javascript:, data:, user:pass@, porturi, alte căi pe google.<tld>
// (/url, /amp/s/…, /search), segmente „/.” sau „%2e” (ex. /maps/../url), spații, caractere non-ASCII.
export const GOOGLE_REVIEW_URL_MAX = 500;

// Domeniile Google ale țărilor (un nivel sau două). Păstrați lista identică în migrarea 011.
const GOOGLE_TLDS =
  "com|ro|de|fr|it|es|hu|bg|nl|pl|at|be|ch|cz|sk|si|hr|rs|md|gr|pt|ie|dk|se|no|fi|ee|lv|lt|lu|ca|ru|ua" +
  "|co\\.uk|com\\.au|co\\.nz|co\\.za|co\\.in|co\\.il|co\\.jp|com\\.br|com\\.mx|com\\.ar|com\\.tr|com\\.cy";

// Caractere permise în cale / interogare (RFC 3986 neescapate + %XX); fără spații, < > " \ ` { } | ^
const P = "[A-Za-z0-9._~!$&'()*+,;=:@%/-]";
const Q = "[A-Za-z0-9._~!$&'()*+,;=:@%/?-]";
const ID = "[A-Za-z0-9_-]+";

// Sursa regexului, identică (caracter cu caracter) cu cea din migrarea 011; testul o compară cu fișierul SQL.
export const GOOGLE_REVIEW_URL_SOURCE =
  "^(?!.*(/\\.|%2e))https://(" +
  `g\\.page/(r/${ID}(/review)?|${ID}/review)/?` +
  `|g\\.co/kgs/${ID}/?` +
  `|maps\\.app\\.goo\\.gl/${ID}/?` +
  `|goo\\.gl/maps/${ID}/?` +
  `|search\\.google\\.com/local/writereview\\?${Q}*` +
  `|(www\\.|maps\\.)?google\\.(${GOOGLE_TLDS})/maps(/${P}*)?` +
  `|maps\\.google\\.(${GOOGLE_TLDS})/?` +
  `)(\\?${Q}*)?(#${Q}*)?$`;

export const GOOGLE_REVIEW_URL = new RegExp(GOOGLE_REVIEW_URL_SOURCE, "i");

export const isGoogleReviewUrl = (url: string) =>
  typeof url === "string" && url.length <= GOOGLE_REVIEW_URL_MAX && GOOGLE_REVIEW_URL.test(url);
