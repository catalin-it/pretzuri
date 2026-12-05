import { defineRouting } from "next-intl/routing";

// Romanian is always the default: "/" goes to /ro whatever the browser language (founder, 2026-12-05). English only
// through an explicit /en URL or the RO/EN switcher in the header. No locale cookie: the URL carries the language.
export const routing = defineRouting({
  locales: ["ro", "en"],
  defaultLocale: "ro",
  localeDetection: false,
  localeCookie: false,
});

export type Locale = (typeof routing.locales)[number];
