/**
 * Message namespaces that client components need. Only these are serialized into every page; server components
 * read the full catalog on the server. A unit test scans client components and fails when one is missing.
 * Dotted entries ("Admin.mfa") send only that sub-tree.
 */
export const CLIENT_NAMESPACES = [
  "Account",
  "Admin.mfa",
  "Alerts",
  "Auth",
  "Compare",
  "Contact",
  "Error",
  "Favorites",
  "Header",
  "PriceHistory",
  "Pwa",
  "Reviews",
  "Search",
  "Share",
] as const;

type Tree = { [key: string]: unknown };

export function pickClientMessages(messages: Tree, namespaces: readonly string[] = CLIENT_NAMESPACES): Tree {
  const out: Tree = {};
  for (const ns of namespaces) {
    const path = ns.split(".");
    let src: unknown = messages;
    for (const part of path) src = src && typeof src === "object" ? (src as Tree)[part] : undefined;
    if (src === undefined) continue;
    let dst = out;
    path.slice(0, -1).forEach((part) => {
      dst[part] = (dst[part] as Tree | undefined) ?? {};
      dst = dst[part] as Tree;
    });
    dst[path[path.length - 1]] = src;
  }
  return out;
}
