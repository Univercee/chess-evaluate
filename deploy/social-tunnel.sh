#!/bin/sh
# The SSH tunnel to the proxy abroad for the social networks (the social-tunnel service of
# compose.admin.yml, profile "tunnel"; server/SOCIAL.md, "Прокси"). The proxy is
# https://github.com/Univercee/telegram-api-proxy in its key mode (PROXY_AUTH=key), the same as
# EasyMusic's telegram-tunnel: ssh forwards port 8888 of this container to it, and the admin
# server names http://social-tunnel:8888 as its proxy (set in the panel). The whole way to the
# proxy is encrypted, so the provider doesn't see which APIs are asked for.
#
#   TUNNEL_HOST      the proxy's server
#   TUNNEL_PORT      its SSH port (PROXY_PORT there), 8888 unless said
#   TUNNEL_HOST_KEY  its own key, as `ssh-keyscan -p PORT HOST` prints it: nobody else is taken
#                    for it
#   /run/social-tunnel/key   the private key whose public half the proxy admits
#
# When the connection drops, ssh ends, the container ends and Docker starts it again.
set -eu

FORWARDED=8888

die() {
    echo "social-tunnel: $*" >&2
    exit 1
}

[ -n "${TUNNEL_HOST:-}" ] || die "SOCIAL_TUNNEL_HOST is not set: the address of the proxy's server"
port="${TUNNEL_PORT:-8888}"
case "$port" in '' | *[!0-9]*) die "SOCIAL_TUNNEL_PORT is not a port: '$port'" ;; esac
[ -f /run/social-tunnel/key ] ||
    die "no private key: SOCIAL_TUNNEL_KEY must name its file (ssh-keygen -t ed25519 -N '' -f ~/.ssh/social-proxy)"

# The proxy's key, from the line ssh-keyscan prints or just its last two words.
# shellcheck disable=SC2086 # split into words on purpose
set -- ${TUNNEL_HOST_KEY:-}
while [ $# -gt 2 ]; do shift; done
if [ $# -ne 2 ] || ! printf '%s' "$1" | grep -Eq '^(ssh-|ecdsa-|sk-)'; then
    die "SOCIAL_TUNNEL_HOST_KEY is not the proxy's key: set it to what 'ssh-keyscan -p $port $TUNNEL_HOST' prints, after checking its fingerprint against the proxy's log"
fi
if [ "$port" = 22 ]; then name="$TUNNEL_HOST"; else name="[$TUNNEL_HOST]:$port"; fi

# A plain Alpine image: the SSH client is added at start
command -v ssh > /dev/null || apk add --no-cache --quiet openssh-client-default ||
    die "could not install the SSH client (apk)"

umask 077
echo "$name $1 $2" > /tmp/known_hosts
# ssh takes a private key only if nobody else may read it: a copy of the mounted one.
cat /run/social-tunnel/key > /tmp/key

echo "social-tunnel: forwarding :$FORWARDED to the proxy at $TUNNEL_HOST:$port"
exec ssh -N -T \
    -i /tmp/key -o IdentitiesOnly=yes \
    -p "$port" \
    -o BatchMode=yes \
    -o StrictHostKeyChecking=yes -o UserKnownHostsFile=/tmp/known_hosts \
    -o ConnectTimeout=15 -o ServerAliveInterval=30 -o ServerAliveCountMax=3 \
    -o ExitOnForwardFailure=yes \
    -L "0.0.0.0:$FORWARDED:127.0.0.1:8889" \
    "tunnel@$TUNNEL_HOST"
