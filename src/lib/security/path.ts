// A path with a malformed percent-escape (e.g. "/ro/p/%E0%A4%A") cannot be decoded: Next.js then fails while
// matching the route and answers 500. The proxy answers 400 instead, like the public reverse proxy does.
export function isMalformedPath(pathname: string): boolean {
  try {
    decodeURIComponent(pathname);
    return false;
  } catch {
    return true;
  }
}
