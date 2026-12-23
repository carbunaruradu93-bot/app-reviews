// O vizită = un rând de feedback, ținut în sessionStorage (per filă, per link). La o încărcare nouă a paginii
// continuăm vizita (ca un refresh să nu dubleze nota), dar pornim una nouă când e probabil alt client pe
// același dispozitiv (tabletă la recepție): mesajul a fost deja trimis sau ultima salvare e veche. Altfel
// nota lui ar înlocui-o pe a celui dinainte și i-ar păstra mesajul și telefonul. Fără importuri (testat direct).
export const VISIT_IDLE_MS = 10 * 60_000;

export function startsNewVisit(p: { id: string | null; messageSentFor: string | null; savedAt: string | null; now: number }): boolean {
  if (!p.id) return false;
  if (p.messageSentFor === p.id) return true;
  const at = Number(p.savedAt);
  return !p.savedAt || !Number.isFinite(at) || Math.abs(p.now - at) > VISIT_IDLE_MS;
}
