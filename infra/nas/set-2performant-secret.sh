#!/usr/bin/env bash
# Store the 2Performant affiliate credentials on the NAS WITHOUT putting them in git, on a command line or on screen.
# Run it yourself in a Git Bash terminal (it prompts; secrets are hidden):
#   bash infra/nas/set-2performant-secret.sh dev
# or from a local file outside the repo (lines email=, password=, user_key=):
#   bash infra/nas/set-2performant-secret.sh prod /c/Users/<you>/pretzuri-secrets/2performant.txt
# Written to <env folder>/worker/2performant.secret.env (mode 600), loaded by the worker container as
# TWOPERFORMANT_EMAIL / TWOPERFORMANT_PASSWORD (API sign-in) and TWOPERFORMANT_USER_KEY (the "user key header" shown in
# the account, optional). Then apply: bash infra/nas/deploy-worker.sh dev   (prod: only on the founder's go, with --yes)
set -euo pipefail

ENV="${1:?usage: set-2performant-secret.sh <dev|prod>}"
case "$ENV" in dev|prod) ;; *) echo "env must be dev or prod" >&2; exit 1 ;; esac
. "$(dirname "$0")/lib/project.sh"; nas_resolve "$ENV"
FILE="${2:-}"
if [ -n "$FILE" ]; then
  # Non-interactive: a local file OUTSIDE the repo with lines email=..., password=..., user_key=... (user_key may be
  # empty: the stored one is kept). Values are never printed. Delete the file afterwards.
  [ -f "$FILE" ] || { echo "file not found: $FILE" >&2; exit 1; }
  val() { sed -n "s/^[[:space:]]*$1[[:space:]]*=//p" "$FILE" | head -n1 | tr -d '\r' | sed 's/^[[:space:]]*//;s/[[:space:]]*$//'; }
  TP_E="$(val email)"
  TP_P="$(val password)"
  TP_K="$(val user_key)"
else
  [ -t 0 ] || { echo "run this interactively in a Git Bash terminal" >&2; exit 1; }
  read -r -p "2Performant account email: " TP_E
  read -r -s -p "2Performant account password (hidden): " TP_P; echo
  read -r -s -p "2Performant user key header value (hidden, Enter to keep the stored one): " TP_K; echo
fi
[ -n "$TP_E" ] && [ -n "$TP_P" ] || { echo "email and password are required" >&2; exit 1; }
case "$TP_E$TP_P$TP_K" in *$'\n'*|*$'\r'*) echo "unsupported character in input" >&2; exit 1 ;; esac

# Values travel over the ssh stdin only, base64-encoded so any character in the password survives (never on a command
# line, never echoed).
{ printf '%s' "$TP_E" | base64 -w0; echo; printf '%s' "$TP_P" | base64 -w0; echo; printf '%s' "$TP_K" | base64 -w0; echo; } \
  | ssh -o BatchMode=yes "$NAS_HOST" "
  set -e
  mkdir -p $NAS_BASE/worker && cd $NAS_BASE/worker
  IFS= read -r E; IFS= read -r P; IFS= read -r K
  if [ -z \"\$K\" ] && [ -f 2performant.secret.env ]; then K=\$(sed -n 's/^TWOPERFORMANT_USER_KEY_B64=//p' 2performant.secret.env); fi
  umask 077
  {
    printf 'TWOPERFORMANT_EMAIL_B64=%s\n' \"\$E\"
    printf 'TWOPERFORMANT_PASSWORD_B64=%s\n' \"\$P\"
    printf 'TWOPERFORMANT_USER_KEY_B64=%s\n' \"\$K\"
  } > 2performant.secret.env.tmp
  mv 2performant.secret.env.tmp 2performant.secret.env
  chmod 600 2performant.secret.env
  echo \"2Performant credentials stored: \$(grep -cE '^TWOPERFORMANT_(EMAIL|PASSWORD)_B64=.+' 2performant.secret.env) of 2 required, user key: \$(grep -cE '^TWOPERFORMANT_USER_KEY_B64=.+' 2performant.secret.env)\"
" 2> >(grep -vE 'post-quantum|store now|pq.html' >&2)
unset TP_E TP_P TP_K
