#!/usr/bin/env bash
set -euo pipefail

all=0
case "${1:-}" in
    "") ;;
    --all) all=1 ;;
    *)
        echo "Usage: scripts/dev/clean.sh [--all]" >&2
        exit 2
        ;;
esac

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"

if ! docker info >/dev/null 2>&1; then
    echo "Docker isn't responding: start Docker Desktop, then try again." >&2
    exit 1
fi

if (( all )); then
    bun run supabase db reset
else
    echo "Nothing to clean: the database tests roll back and use no test database of their own. With --all, the local database is rebuilt from the migrations."
fi
