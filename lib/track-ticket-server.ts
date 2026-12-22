import "server-only";
import { signTrackTicket, trackTicketKey, verifyTrackTicket } from "@/lib/track-ticket";

// Cheia biletelor de vizită pentru /api/track (lib/track-ticket.ts), doar pe server
const key = () => trackTicketKey(process.env);

let warned = false;
function keyOrWarn() {
  const k = key();
  if (!k && !warned) {
    warned = true;
    console.error("track: no TRACK_TICKET_SECRET / SUPABASE_SERVICE_ROLE_KEY in production; Google clicks are not counted");
  }
  return k;
}

export function issueTrackTicket(slug: string): string | null {
  const k = keyOrWarn();
  return k ? signTrackTicket(k, slug) : null;
}

export function checkTrackTicket(slug: string, ticket: unknown): string | null {
  const k = keyOrWarn();
  return k ? verifyTrackTicket(k, slug, ticket) : null;
}
