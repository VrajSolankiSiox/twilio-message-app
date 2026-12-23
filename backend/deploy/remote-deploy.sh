#!/usr/bin/env bash
# Runs on the VM. .github/workflows/deploy-api.yml pipes it in over SSH:
#   ssh vm 'bash -s' < backend/deploy/remote-deploy.sh
#
# 1. Moves every checkout to origin/main. Local edits are stashed and local
#    commits are kept on a backup branch, so a drifted VM never blocks a deploy.
# 2. Runs `npm ci` in the service directory when node_modules was not built
#    from the current package-lock.json.
# 3. Restarts the API and waits for /health to answer.
# 4. Installs backend/deploy/Caddyfile when it differs from the live one.
#
# Any failure stops the deploy and prints the reason as a GitHub error.

set -euo pipefail

# Everything lives in main(): bash reads the whole function before running it,
# so a command that reads stdin cannot swallow the rest of this script.
main() {
  local service="${SERVICE:-revenelx-api}"
  local branch="${BRANCH:-main}"
  local health_url="${HEALTH_URL:-http://127.0.0.1:4000/health}"
  local caddy_live="${CADDY_LIVE:-/etc/caddy/Caddyfile}"
  local home_checkout="${HOME_CHECKOUT:-$HOME/revenelxapp/twilio-message-app}"

  step "Preflight on $(hostname) as $(id -un)"
  sudo -n true 2>/dev/null || fail "$(id -un) needs passwordless sudo on the VM."
  command -v git >/dev/null || fail "git is not installed on the VM."
  command -v curl >/dev/null || fail "curl is not installed on the VM."

  # Deploy the directory systemd actually runs, whatever the unit says today.
  local app_dir
  app_dir=$(systemctl show -p WorkingDirectory --value "$service" 2>/dev/null || true)
  app_dir=${app_dir#-}
  [ -n "$app_dir" ] || fail "systemd has no $service unit with a WorkingDirectory."
  [ -e "$app_dir/.git" ] || fail "$app_dir (WorkingDirectory of $service) is not a git checkout, so there is nothing to update."
  app_dir=$(readlink -f "$app_dir")
  echo "Service directory: $app_dir"

  sync_checkout "$app_dir" "$branch"
  if [ -e "$home_checkout/.git" ] && [ "$(readlink -f "$home_checkout")" != "$app_dir" ]; then
    sync_checkout "$(readlink -f "$home_checkout")" "$branch"
  fi

  install_deps "$app_dir"

  step "Restarting $service"
  sudo -n systemctl restart "$service"
  wait_healthy "$service" "$health_url"

  sync_caddy "$app_dir/backend/deploy/Caddyfile" "$caddy_live"

  step "Deployed $(in_dir "$app_dir" git_in "$app_dir" log -1 --format='%h %s')"
}

step() { printf '\n==> %s\n' "$*"; }

fail() {
  printf '::error::%s\n' "$*"
  exit 1
}

# Run a command as the user who owns DIR: as me if I own it, otherwise as root.
# The old workflow ran git as me in the home checkout and as root in /opt.
in_dir() {
  local dir=$1
  shift
  if [ -O "$dir" ]; then "$@"; else sudo -n -H "$@"; fi
}

# safe.directory: root may run git in a checkout it does not own.
# user.*: `git stash` makes a commit and fails if the VM has no identity set.
git_in() {
  local dir=$1
  shift
  git -c safe.directory="$dir" -c user.name="deploy" -c user.email="deploy@localhost" -C "$dir" "$@"
}

# `npm ci` when package-lock.json differs from what node_modules was built from.
# It installs into a temp directory first, so a failed install leaves the
# running API's node_modules untouched.
install_deps() {
  local dir=$1
  local stamp="$dir/node_modules/.deploy-lock.sha256"
  local want have
  want=$(sha256sum "$dir/package-lock.json" | cut -d' ' -f1)
  have=$(cat "$stamp" 2>/dev/null || true)
  if [ -d "$dir/node_modules" ] && [ "$want" = "$have" ]; then
    echo "node_modules matches package-lock.json; skipping npm ci."
    return 0
  fi

  step "Installing dependencies in $dir"
  local work
  work=$(in_dir "$dir" mktemp -d "$dir/.deploy-npm.XXXXXX")
  in_dir "$dir" cp "$dir/package.json" "$dir/package-lock.json" "$work/"
  if [ -f "$dir/.npmrc" ]; then in_dir "$dir" cp "$dir/.npmrc" "$work/"; fi

  # tsx is a devDependency and start:api needs it, so dev packages stay.
  if ! in_dir "$dir" bash -c 'cd "$1" && npm ci --include=dev --no-audit --no-fund' _ "$work" </dev/null; then
    in_dir "$dir" rm -rf -- "$work"
    fail "npm ci failed. node_modules in $dir was left as it was and the service was not restarted."
  fi

  if [ -d "$dir/node_modules" ]; then
    in_dir "$dir" mv "$dir/node_modules" "$work/node_modules.old"
  fi
  in_dir "$dir" mv "$work/node_modules" "$dir/node_modules"
  in_dir "$dir" rm -rf -- "$work"
  printf '%s\n' "$want" | in_dir "$dir" tee "$stamp" >/dev/null
}

sync_checkout() {
  local dir=$1 branch=$2
  step "Updating $dir to origin/$branch"

  # Earlier root-run pulls can leave root-owned files in .git, which breaks
  # the next pull as the owner. Hand them back.
  if [ -O "$dir" ]; then
    sudo -n find "$dir/.git" ! -user "$(id -un)" -exec chown "$(id -un):" {} + 2>/dev/null || true
  fi

  in_dir "$dir" git_in "$dir" fetch --quiet --prune origin "$branch" ||
    fail "git fetch failed in $dir. Check that the VM can reach GitHub and that 'origin' points at the repo."

  if [ -n "$(in_dir "$dir" git_in "$dir" status --porcelain --untracked-files=no)" ]; then
    in_dir "$dir" git_in "$dir" stash push --quiet -m "deploy auto-stash $(date -u +%FT%TZ)"
    echo "Local edits in $dir were stashed. See them with: git -C $dir stash list"
  fi

  if ! in_dir "$dir" git_in "$dir" merge-base --is-ancestor HEAD "origin/$branch"; then
    local backup
    backup="pre-deploy-$(date -u +%Y%m%d-%H%M%S)"
    in_dir "$dir" git_in "$dir" branch "$backup" HEAD
    echo "HEAD in $dir had commits that are not on origin/$branch. They are kept on branch $backup."
  fi

  in_dir "$dir" git_in "$dir" checkout --quiet --force -B "$branch" "origin/$branch"
  echo "Now at $(in_dir "$dir" git_in "$dir" log -1 --format='%h %s')"
}

wait_healthy() {
  local service=$1 url=$2
  local tries=30
  for ((i = 1; i <= tries; i++)); do
    if curl -fsS -m 3 "$url" >/dev/null 2>&1; then
      echo "$url answered after ${i} tries."
      return 0
    fi
    sleep 2
  done
  echo "Last 60 lines of the $service log:"
  sudo -n journalctl -u "$service" -n 60 --no-pager || true
  fail "$service restarted but $url did not answer within $((tries * 2))s. The log above shows why."
}

sync_caddy() {
  local src=$1 live=$2
  if ! command -v caddy >/dev/null 2>&1 || [ ! -f "$src" ]; then
    echo "Caddy or $src not present; leaving Caddy alone."
    return 0
  fi
  if sudo -n cmp -s "$src" "$live"; then
    echo "Caddyfile unchanged."
    return 0
  fi
  step "Installing Caddyfile"
  sudo -n caddy validate --adapter caddyfile --config "$src" ||
    fail "backend/deploy/Caddyfile does not validate. $live was left as it was."
  sudo -n install -m 644 "$src" "$live"
  sudo -n systemctl reload caddy ||
    fail "Caddy refused the new Caddyfile. Run on the VM: sudo journalctl -u caddy -n 50"
}

main "$@"
