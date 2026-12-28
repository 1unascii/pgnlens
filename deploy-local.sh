#!/bin/bash
# Deploy PGNLens from your own machine: ./deploy-local.sh
#
# Checks that main is pushed, then SSHes to the server and runs its deploy.sh (pull, build,
# collectstatic, migrate, restart, smoke tests). sudo on the server asks for your password.
# Only what's pushed to GitHub gets deployed; local uncommitted changes don't.

set -euo pipefail

SERVER="earl@162.243.52.107"
APP_DIR="/var/www/pgnlens"

cd "$(dirname "$0")"

git fetch -q origin main
if [ "$(git rev-parse main)" != "$(git rev-parse origin/main)" ]; then
    echo "Your main ($(git rev-parse --short main)) and GitHub's ($(git rev-parse --short origin/main)) differ."
    echo "Push or pull main first; the server deploys GitHub's main."
    exit 1
fi
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    echo "Note: you have uncommitted changes. They won't be deployed."
fi

echo "Deploying $(git log -1 --format='%h %s' origin/main) to $SERVER"
read -r -p "Go ahead? [y/N] " answer
case "$answer" in
    y|Y|yes|Yes) ;;
    *) echo "Cancelled."; exit 0 ;;
esac

# -t so sudo can ask for your password; a login shell so npm and pipenv are on the PATH
ssh -t "$SERVER" "cd $APP_DIR && bash -l ./deploy.sh"
