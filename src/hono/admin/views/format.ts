import type { Grant } from "../../../types.js";

/** Unix seconds as a fixed UTC timestamp, so server-rendered times do not depend on the host zone. */
export function formatTime(seconds: number, locale: string): string {
  const text = new Date(seconds * 1000).toLocaleString(locale, {
    timeZone: "UTC",
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${text} UTC`;
}

/** One grant per line, e.g. `GET /admin`. */
export function formatGrants(grants: Grant[] | undefined): string {
  return grants?.map((g) => `${g.method} ${g.path}`).join("\n") || "—";
}
