#!/usr/bin/env bash
# Store the operator identity shown on the legal pages (privacy, terms, legal info, security.txt) in the
# NAS-only <env>/web/operator.env, WITHOUT putting it in git. The operator is a private individual, so name and
# postal address are personal data: they must never be committed.
# Run it yourself in a terminal (it prompts):
#   bash infra/nas/set-operator.sh dev
# Then apply: bash infra/nas/deploy-web.sh dev        (prod: set-operator.sh prod, deploy-web.sh prod --yes)
set -euo pipefail

ENV="${1:?usage: set-operator.sh <dev|prod>}"
case "$ENV" in dev|prod) ;; *) echo "env must be dev or prod" >&2; exit 1 ;; esac
. "$(dirname "$0")/lib/project.sh"; nas_resolve "$ENV"
[ -t 0 ] || { echo "run this interactively in a terminal" >&2; exit 1; }

read -r -p "Full name (as published on the legal pages): " OP_NAME
read -r -p "Postal address for correspondence: " OP_ADDR
read -r -p "Contact email (also the DSA / GDPR / security contact): " OP_MAIL
[ -n "$OP_NAME" ] && [ -n "$OP_ADDR" ] && [ -n "$OP_MAIL" ] || { echo "all three values are required" >&2; exit 1; }
[[ "$OP_MAIL" =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || { echo "not an email address" >&2; exit 1; }
case "$OP_NAME$OP_ADDR$OP_MAIL" in *"'"*|*'\'*|*'$'*|*'`'*) echo "quotes, \\, \$ and \` are not supported" >&2; exit 1 ;; esac

# Values travel over the ssh stdin only (never on a command line). Single-quoted so `. ./operator.env` is safe.
printf "LEGAL_OPERATOR_NAME='%s'\nLEGAL_OPERATOR_ADDRESS='%s'\nLEGAL_OPERATOR_EMAIL='%s'\n" \
  "$OP_NAME" "$OP_ADDR" "$OP_MAIL" | nas_ssh "
  set -e
  mkdir -p '$NAS_BASE/web'
  umask 077
  cat > '$NAS_BASE/web/operator.env'
  chmod 600 '$NAS_BASE/web/operator.env'
  echo \"operator.env stored: \$(grep -cE '^LEGAL_OPERATOR_[A-Z]+=.+' '$NAS_BASE/web/operator.env') of 3 values\"
"
unset OP_NAME OP_ADDR OP_MAIL
echo "Now run: bash infra/nas/deploy-web.sh $ENV$([ "$ENV" = prod ] && echo ' --yes')"
