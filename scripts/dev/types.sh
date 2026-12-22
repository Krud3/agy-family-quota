#!/usr/bin/env bash
set -euo pipefail

check=0
case "$#:${1:-}" in
    "0:") ;;
    "1:--check") check=1 ;;
    *)
        echo "Usage: scripts/dev/types.sh [--check]" >&2
        exit 2
        ;;
esac

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"

types=web/src/shared/api/database.types.ts
generated="$(mktemp)"
trap 'rm -f "$generated"' EXIT

if ! bun run supabase gen types --schema public typescript \
    | bun run biome check --write --stdin-file-path="$types" >"$generated"; then
    echo "The types couldn't be generated. Is the local Supabase running? Start it with scripts/dev/up.sh." >&2
    exit 1
fi

if (( check )); then
    if ! diff -u "$types" "$generated"; then
        echo "$types doesn't match the database: run scripts/dev/types.sh and commit the result." >&2
        exit 1
    fi
else
    cp "$generated" "$types"
fi
