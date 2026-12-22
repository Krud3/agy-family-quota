#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"

heavy_lock() {
    if [[ -n "${NEN_HEAVY_LOCK:-}" ]]; then
        return
    fi
    local lock="${XDG_CACHE_HOME:-$HOME/.cache}/nen/heavy.lock"
    mkdir -p "$(dirname "$lock")" 2>/dev/null || true
    if { exec 9>>"$lock"; } 2>/dev/null || { exec 9<"$lock"; } 2>/dev/null; then
        if ! flock -n 9; then
            echo "Waiting for another heavy run to finish ($lock)..."
            flock 9
        fi
        export NEN_HEAVY_LOCK="$lock"
    else
        echo "Running without the machine-wide lock: $lock can't be created here. Run this script once outside the sandbox to create it." >&2
    fi
}

database=()
page=()
typescript=()
for path in "$@"; do
    if [[ ! -e "$path" ]]; then
        echo "Not found: $path (paths start at the repo's root, such as supabase/tests/usage_test.sql)" >&2
        exit 2
    fi
    path="$(realpath "$path")"
    if [[ "$path" == "$root"/supabase/* ]]; then
        database+=("$path")
    elif [[ "$path" == "$root/web" || "$path" == "$root"/web/* ]]; then
        page+=("$path")
    else
        typescript+=("$path")
    fi
done

if (( $# == 0 )); then
    heavy_lock
fi

if (( $# == 0 )); then
    bun run test
fi

if (( ${#typescript[@]} > 0 )); then
    bun test "${typescript[@]}"
fi

if (( ${#page[@]} > 0 )); then
    (cd web && bun test "${page[@]}")
fi

if (( $# == 0 || ${#database[@]} > 0 )); then
    if ! docker info >/dev/null 2>&1; then
        echo "Docker isn't responding: start Docker Desktop, then try again." >&2
        exit 1
    fi
    bun run supabase start
    bun run supabase db reset
    scripts/dev/types.sh --check
    bun run supabase test db "${database[@]}"
fi
