#!/bin/sh
# Puts the Ponistra agent on this server in server mode and enrolls it (agent/API.md, Server
# mode). Ponistra serves this file with its placeholders filled in; the program comes from
# GHCR by the digest of this platform's manifest, each piece checked against its digest
# before anything of it runs.
main() {
	set -eu
	umask 022
	ponistra='@PONISTRA@'
	code='@CODE@'
	version='@VERSION@'
	repo=bacinac/ponistra-agent
	[ "$(id -u)" = 0 ] || { echo "Run as root (sudo)." >&2; exit 1; }
	[ -d /run/systemd/system ] || { echo "systemd does not run here." >&2; exit 1; }
	for each in curl tar gzip sha256sum; do
		command -v "$each" >/dev/null || { echo "$each is missing." >&2; exit 1; }
	done
	case $(uname -m) in
	x86_64 | amd64) digest='@AMD64@' ;;
	aarch64 | arm64) digest='@ARM64@' ;;
	*) echo "The agent is built for x86_64 and aarch64, not $(uname -m)." >&2; exit 1 ;;
	esac
	work=$(mktemp -d)
	trap 'rm -rf "$work"' EXIT

	token=$(curl -fsS "https://ghcr.io/token?scope=repository:$repo:pull" |
		sed -n 's/.*"token" *: *"\([^"]*\)".*/\1/p')
	[ -n "$token" ] || { echo "GHCR gave no token." >&2; exit 1; }
	curl -fsS -o "$work/manifest" -H "Authorization: Bearer $token" \
		-H 'Accept: application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json' \
		"https://ghcr.io/v2/$repo/manifests/$digest"
	checked "$work/manifest" "$digest"
	# One object per line: the layer is the one whose media type names a layer.
	layer=$(tr -d ' \t\r\n' <"$work/manifest" | tr '{}' '\n' | grep 'layer' | grep -o 'sha256:[0-9a-f]\{64\}')
	[ "$(printf '%s\n' "$layer" | wc -l)" = 1 ] && [ -n "$layer" ] ||
		{ echo "$digest is not the agent's image of one layer." >&2; exit 1; }
	curl -fsSL -o "$work/layer" -H "Authorization: Bearer $token" "https://ghcr.io/v2/$repo/blobs/$layer"
	checked "$work/layer" "$layer"
	mkdir "$work/agent"
	tar -xzf "$work/layer" -C "$work/agent" --no-same-owner
	[ "$("$work/agent/ponistra-agent" version)" = "$version" ] ||
		{ echo "The image holds another version than $version." >&2; exit 1; }
	"$work/agent/ponistra-agent" server install "$ponistra" "$code"
}

# checked fails unless the file's sha256 is the digest.
checked() {
	[ "sha256:$(sha256sum "$1" | cut -d' ' -f1)" = "$2" ] || { echo "GHCR gave other bytes for $2." >&2; exit 1; }
}

main
