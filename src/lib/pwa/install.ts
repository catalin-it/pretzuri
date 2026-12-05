// Which "install the app" offer to show. Pure (unit-tested).
export type InstallMode = "none" | "prompt" | "ios";

export function installMode(o: { userAgent: string; standalone: boolean; canPrompt: boolean }): InstallMode {
  if (o.standalone) return "none";
  if (o.canPrompt) return "prompt";
  // iOS/iPadOS Safari has no install API: explain "Share -> Add to Home Screen". Other iOS browsers (CriOS, FxiOS,
  // EdgiOS) can also add to the home screen since iOS 16.4, through the same Share menu.
  const ios = /iPhone|iPad|iPod/.test(o.userAgent) || (/Macintosh/.test(o.userAgent) && /Mobile\//.test(o.userAgent));
  return ios ? "ios" : "none";
}
