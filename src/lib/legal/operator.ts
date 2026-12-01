// Operator (controller / service provider) identity for the legal pages, imprint and security.txt.
// The operator is a natural person: name and contact address are personal data, so they live only in the
// NAS-side `operator.env` (infra/nas/set-operator.sh), never in git or in messages/*.json.

export type LegalOperator = {
  name: string | null;
  address: string | null;
  email: string | null;
};

function clean(value: string | undefined): string | null {
  const v = value?.trim();
  return v ? v : null;
}

/** Server-only: read at request time (every page is dynamic), so PROD needs no rebuild to change it. */
export function getLegalOperator(env: Record<string, string | undefined> = process.env): LegalOperator {
  return {
    name: clean(env.LEGAL_OPERATOR_NAME),
    address: clean(env.LEGAL_OPERATOR_ADDRESS),
    email: clean(env.LEGAL_OPERATOR_EMAIL),
  };
}

export function isOperatorComplete(op: LegalOperator): boolean {
  return Boolean(op.name && op.address && op.email);
}

/** RFC 9116 security.txt body, or null when no contact email is configured. */
export function buildSecurityTxt(op: LegalOperator, siteUrl: string, now = new Date()): string | null {
  if (!op.email) return null;
  const expires = new Date(now.getTime() + 180 * 24 * 60 * 60 * 1000);
  const base = siteUrl.replace(/\/+$/, "");
  return [
    `Contact: mailto:${op.email}`,
    `Expires: ${expires.toISOString().replace(/\.\d{3}Z$/, ".000Z")}`,
    "Preferred-Languages: ro, en",
    `Canonical: ${base}/.well-known/security.txt`,
    `Policy: ${base}/en/informatii-legale`,
    "",
  ].join("\n");
}
