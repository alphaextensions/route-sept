/** The name of the header that gives the pages their nonce. */
export const NONCE_HEADER = "x-nonce";

/**
 * What a page may load and run: our own files, and only scripts that carry this visit's nonce, or that those load.
 * Styles may stand in the HTML, because the pages set widths and colours there. Recordings are played from blob: addresses.
 */
export function contentPolicy(nonce: string): string {
  // React's error messages in development need eval.
  const dev = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
