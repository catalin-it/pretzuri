#!/usr/bin/env bash
# Store the Profitshare affiliate API credentials on the NAS WITHOUT putting them in git, on a command line or on
# screen. Run it yourself in a terminal (it prompts; the key is hidden):
#   bash infra/nas/set-profitshare-secret.sh dev
# Written to <env folder>/worker/profitshare.secret.env (mode 600), loaded by the worker container.
# Then apply: bash infra/nas/deploy-worker.sh dev   (prod: only on the founder's go, with --yes)
set -euo pipefail

ENV="${1:?usage: set-profitshare-secret.sh <dev|prod>}"
case "$ENV" in dev|prod) ;; *) echo "env must be dev or prod" >&2; exit 1 ;; esac
. "$(dirname "$0")/lib/project.sh"; nas_resolve "$ENV"
[ -t 0 ] || { echo "run this interactively in a terminal" >&2; exit 1; }

read -r -p "Profitshare API user: " PS_U
read -r -s -p "Profitshare API key (hidden): " PS_K; echo
[ -n "$PS_U" ] && [ -n "$PS_K" ] || { echo "both values are required" >&2; exit 1; }
case "$PS_U$PS_K" in *$'\n'*|*"'"*|*'"'*|*' '*) echo "unsupported character in input" >&2; exit 1 ;; esac

# Values travel over the ssh stdin only (never on a command line, never echoed).
printf '%s\n%s\n' "$PS_U" "$PS_K" | ssh -o BatchMode=yes pretzuri-nas "
  set -e
  mkdir -p $NAS_BASE/worker && cd $NAS_BASE/worker
  IFS= read -r U; IFS= read -r K
  umask 077
  printf 'PROFITSHARE_API_USER=%s\nPROFITSHARE_API_KEY=%s\n' \"\$U\" \"\$K\" > profitshare.secret.env.tmp
  mv profitshare.secret.env.tmp profitshare.secret.env
  chmod 600 profitshare.secret.env
  echo \"Profitshare credentials stored: \$(grep -cE '^PROFITSHARE_API_(USER|KEY)=.+' profitshare.secret.env) of 2\"
" 2> >(grep -vE 'post-quantum|store now|pq.html' >&2)
unset PS_U PS_K
