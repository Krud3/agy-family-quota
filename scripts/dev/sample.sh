#!/usr/bin/env bash
set -euo pipefail

if (( $# > 0 )); then
    echo "Usage: scripts/dev/sample.sh" >&2
    exit 2
fi

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"

if ! docker info >/dev/null 2>&1; then
    echo "Docker isn't responding: start Docker Desktop, then try again." >&2
    exit 1
fi

if ! bun run supabase status >/dev/null 2>&1; then
    echo "The local Supabase isn't running: start it with scripts/dev/up.sh from the main checkout." >&2
    exit 1
fi

bun run supabase db query --file supabase/sample.sql
