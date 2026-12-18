// Linkul de recenzie Google: doar https:// și o adresă Google. Același tipar ca verificarea din
// baza de date (migrarea 009, businesses_google_url_host); orice schimbare se face în ambele locuri.
// Acceptă: g.page/r/…/review, g.co/…, maps.app.goo.gl/…, goo.gl/maps/…, google.<tld>/…
// (google.com, google.ro, google.co.uk, maps.google.com, search.google.com/local/writereview?…).
export const GOOGLE_REVIEW_URL =
  /^https:\/\/(g\.page|g\.co|([a-z0-9-]+\.)*goo\.gl|([a-z0-9-]+\.)*google\.[a-z]{2,3}(\.[a-z]{2})?)(:[0-9]{1,5})?([/?#]\S*)?$/i;

export const isGoogleReviewUrl = (url: string) => GOOGLE_REVIEW_URL.test(url);
