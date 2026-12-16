/**
 * Strips "-free", ":free", "_free", or "(free)" markers strictly for visual UI display.
 * Always keep the original unmodified model ID for API requests, pricing lookups, and 9Router routing.
 */
export function stripFreeLabel(value: string): string {
  return value
    .replace(/[:\-_\s]*\(free\)/gi, '')
    .replace(/[:\-_]free(?=\b|$)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}
