/**
 * Next 16 static export writes a page's RSC payload as `<route>/__next.<a>/<b>/__PAGE__.txt`, but the client
 * requests `<route>/__next.<a>.<b>.__PAGE__.txt`. Without this mapping every client-side navigation gets a 404
 * and Next falls back to a full page reload. Returns the path to serve, or null when no rewrite applies.
 */
export function rscAssetPath(pathname: string): string | null {
  const m = pathname.match(/^(.*\/__next\.)([^/]+)\.__PAGE__\.txt$/);
  return m ? `${m[1]}${m[2]!.replace(/\./g, '/')}/__PAGE__.txt` : null;
}
