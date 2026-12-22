#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"

if ! docker info >/dev/null 2>&1; then
    echo "Docker isn't responding: start Docker Desktop, then try again." >&2
    exit 1
fi

git_dir="$(cd "$(git rev-parse --absolute-git-dir)" && pwd -P)"
common_dir="$(cd "$(git rev-parse --git-common-dir)" && pwd -P)"
if [[ "$git_dir" != "$common_dir" ]]; then
    echo "Run scripts/dev/up.sh from the main checkout, not from a worktree: services started here would serve this worktree's code. Worktrees use scripts/dev/test.sh." >&2
    exit 1
fi

bun run supabase start
bun run supabase migration up
