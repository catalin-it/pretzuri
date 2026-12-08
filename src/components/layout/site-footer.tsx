import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { InstallPrompt } from "@/components/pwa/install-prompt";
import { appVersion } from "@/lib/app-version";

const LINKS = [
  ["/reduceri", "drops"],
  ["/cum-ordonam", "ranking"],
  ["/despre-noi", "about"],
  ["/despre-afiliere", "affiliate"],
  ["/confidentialitate", "privacy"],
  ["/termeni", "terms"],
  ["/cookie-uri", "cookies"],
  ["/informatii-legale", "legal"],
  ["/contact", "contact"],
] as const;

export async function SiteFooter() {
  const t = await getTranslations("Footer");
  return (
    <footer className="border-t border-border-subtle bg-surface text-sm text-muted">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6">
        <nav aria-label={t("navLabel")}>
          <ul className="flex flex-wrap gap-x-4 gap-y-2">
            {LINKS.map(([href, key]) => (
              <li key={href}>
                <Link href={href} className="underline hover:text-text">
                  {t(key)}
                </Link>
              </li>
            ))}
            <li>
              <a href="https://anpc.ro" className="underline hover:text-text" target="_blank" rel="noopener noreferrer">
                {t("anpc")}
              </a>
            </li>
          </ul>
        </nav>
        <InstallPrompt />
        <p>{t("disclosure")}</p>
        <p>
          Pretzuri {appVersion.version}
          {appVersion.env === "dev" ? ` · DEV · ${appVersion.commit}` : ""}
        </p>
      </div>
    </footer>
  );
}
