// The operator is a private individual and publishes no name, address or email (founder decision 2026-12-01).
// Every contact (GDPR, DSA, authorities, security, requests for the operator's data) goes through /contact.

/** RFC 9116 security.txt body; the contact is the public contact form (category "security"). */
export function buildSecurityTxt(siteUrl: string, now = new Date()): string {
  const expires = new Date(now.getTime() + 180 * 24 * 60 * 60 * 1000);
  const base = siteUrl.replace(/\/+$/, "");
  return [
    `Contact: ${base}/en/contact?subiect=security`,
    `Expires: ${expires.toISOString().replace(/\.\d{3}Z$/, ".000Z")}`,
    "Preferred-Languages: ro, en",
    `Canonical: ${base}/.well-known/security.txt`,
    `Policy: ${base}/en/informatii-legale`,
    "",
  ].join("\n");
}
