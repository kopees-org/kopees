#!/usr/bin/env bash
# Copies the committed packages/ios to kopees-org/kopees-ios and tags it, because the
# Swift Package Manager needs Package.swift at the top of a repository.
# The version is `sdkVersion` in KopeesClient.swift. Without --push it only shows what would change.
# Usage: scripts/release-ios.sh [--push]
set -euo pipefail
cd "$(dirname "$0")/.."

remote="${KOPEES_IOS_REMOTE:-https://github.com/kopees-org/kopees-ios.git}"
version=$(git show HEAD:packages/ios/Sources/Kopees/Client/KopeesClient.swift | sed -n 's/.*sdkVersion = "\(.*\)".*/\1/p')
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "No version found in KopeesClient.swift"; exit 1; }

copy=$(mktemp -d)
trap 'rm -rf "$copy"' EXIT
git clone --quiet "$remote" "$copy"
# The same author and signing key as in this repository.
for name in user.name user.email user.signingkey; do
  if value=$(git config "$name"); then git -C "$copy" config "$name" "$value"; fi
done
if git -C "$copy" rev-parse --quiet --verify "refs/tags/$version" >/dev/null; then
  echo "$version is already released. Raise sdkVersion first."
  exit 1
fi

git -C "$copy" symbolic-ref HEAD refs/heads/main
git -C "$copy" rm -r --quiet --ignore-unmatch .
git archive HEAD:packages/ios | tar -x -C "$copy"
git -C "$copy" add --all
git -C "$copy" commit --quiet --signoff -m "Kopees for iOS $version" -m "From kopees-org/kopees@$(git rev-parse HEAD)"
git -C "$copy" tag -a "$version" -m "Kopees for iOS $version"
git -C "$copy" show --stat --format='%an <%ae>%n%s%n%b' HEAD | cat
swift test --package-path "$copy" 2>&1 | grep -E 'Executed|error:' | tail -3

if [[ "${1:-}" == "--push" ]]; then
  git -C "$copy" push --quiet --atomic origin main "$version"
  echo "Released $version"
else
  echo "Not pushed. Run again with --push to release $version."
fi
