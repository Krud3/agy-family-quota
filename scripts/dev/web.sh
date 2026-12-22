#!/usr/bin/env bash
set -euo pipefail

if (( $# > 0 )); then
    echo "Usage: scripts/dev/web.sh" >&2
    exit 2
fi

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"

if ! status="$(bun run supabase status -o env 2>/dev/null)"; then
    echo "The local Supabase isn't running: start it with scripts/dev/up.sh from the main checkout." >&2
    exit 1
fi

value_of() {
    sed -n "s/^$1=\"\\(.*\\)\"\$/\\1/p" <<<"$status"
}

url="$(value_of API_URL)"
key="$(value_of PUBLISHABLE_KEY)"
if [[ -z "$url" || -z "$key" ]]; then
    echo "The local Supabase gave no address or publishable key: start it with scripts/dev/up.sh from the main checkout." >&2
    exit 1
fi
unset status

cd web
VITE_SUPABASE_URL="$url" VITE_SUPABASE_PUBLISHABLE_KEY="$key" exec bun run dev
