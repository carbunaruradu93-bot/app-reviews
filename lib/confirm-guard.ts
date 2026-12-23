// Confirmarea în 2 pași: butonul „Da, …” apare exact sub cursor, în locul celui apăsat, deci al doilea clic al
// unui dublu-clic ar confirma singur (ar publica un răspuns pe Google, ar închide conexiunea).
// Un clic de confirmare contează doar după CONFIRM_DELAY_MS de la apariția butonului. Fără importuri (testat direct).
export const CONFIRM_DELAY_MS = 700; // peste intervalul uzual de dublu-clic al sistemelor (500 ms)

// Tasta Enter ținută apăsată repetă clicul la nesfârșit, deci ar trece și de pauză: ignorăm repetările.
// Pe onKeyDown al containerului cu butoane (evenimentul urcă, iar clicul pornește abia după el).
export function ignoreKeyRepeat(e: { key: string; repeat: boolean; preventDefault(): void }) {
  if (e.repeat && (e.key === "Enter" || e.key === " ")) e.preventDefault();
}

export function confirmGuard(now: () => number = Date.now) {
  let openedAt = -Infinity;
  return {
    open: () => { openedAt = now(); },                          // la afișarea butonului de confirmare
    ready: () => now() - openedAt >= CONFIRM_DELAY_MS,          // la clicul pe el
  };
}
