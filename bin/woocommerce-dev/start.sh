#!/bin/sh
# Private HTTPS endpoint for a local Docker WordPress store. No published ports.
set -eu
cd "$(dirname "$0")"
remove=false
if [ "${1:-}" = --remove ]; then remove=true; shift; fi
wp=${1:-wordpress-5050-wordpress-1}
port=${2:-3000}
network=${3:-}
relay="$wp-bigcapital-woo"
tls="$HOME/.local/share/bigcapital/woocommerce-dev/$wp"
plugin=bigcapital-auth-local.php
cert=bigcapital-auth-local/ca.pem
label=local.bigcapital.woocommerce.dev

# Refuse ambiguous container names, ports and network settings.
case $wp in .*|-*|*[!a-zA-Z0-9._-]*) exit 2 ;; esac
case $port in *[!0-9]*) exit 2 ;; esac
if [ "$#" -gt 3 ] || [ "$port" -lt 1 ] || [ "$port" -gt 65535 ]; then
  echo "Usage: $0 [--remove] [wordpress-container [api-port [docker-network]]]" >&2
  exit 2
fi

# Never overwrite or remove an unrelated plugin or local trust certificate.
check_file() {
  docker exec -i -u www-data "$wp" sh -ec '
    cd /var/www/html/wp-content
    [ ! -e "mu-plugins/$1" ] || cmp -s - "mu-plugins/$1"
  ' sh "$1" < "$2" || { echo "Refusing to replace mu-plugins/$1. Remove the previous helper first." >&2; exit 1; }
}

existing=$(docker container inspect -f "{{index .Config.Labels \"$label\"}}" "$relay" 2>/dev/null || true)
if [ -n "$existing" ] && [ "${existing%%/*}" != "$wp" ]; then
  echo "Container $relay is not owned by this helper." >&2
  exit 1
fi
check_file "$plugin" "$plugin"
if $remove; then
  check_file "$cert" "$tls/server.pem"
  docker exec -u www-data "$wp" sh -ec '
    cd /var/www/html/wp-content/mu-plugins
    rm -f bigcapital-auth-local.php bigcapital-auth-local/ca.pem
    rmdir bigcapital-auth-local 2>/dev/null || true
  '
  if [ -n "$existing" ]; then docker rm -f "$relay"; fi
  rm -f "$tls/server.key" "$tls/server.pem"
  rmdir "$tls" 2>/dev/null || true
  echo "Removed local WooCommerce relay and WordPress helper."
  exit
fi

networks=$(docker inspect -f '{{range $name, $_ := .NetworkSettings.Networks}}{{println $name}}{{end}}' "$wp")
network=${network:-$networks}
if [ "$(echo "$network" | wc -l)" -ne 1 ] || ! echo "$networks" | grep -Fxq -- "$network"; then
  echo "Specify one Docker network belonging to $wp." >&2
  exit 1
fi
docker exec -i "$wp" php -l < "$plugin"
umask 077
mkdir -p "$tls"
if [ ! -f "$tls/server.pem" ]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 365 -config /dev/stdin \
    -keyout "$tls/server.key" -out "$tls/server.pem" <<'CERT'
[req]
prompt = no
distinguished_name = name
x509_extensions = extensions
[name]
CN = bc-woo-callback.test
[extensions]
subjectAltName = DNS:bc-woo-callback.test
basicConstraints = critical,CA:FALSE
extendedKeyUsage = serverAuth
CERT
fi
check_file "$cert" "$tls/server.pem"

owner="$wp/$network/$port"
if [ -n "$existing" ]; then
  if [ "$existing" != "$owner" ]; then
    echo "Run $0 --remove $wp before changing networks or ports." >&2
    exit 1
  fi
  docker start "$relay"
else
  set --
  if [ "$(uname -s)" = Linux ]; then set -- --add-host=host.docker.internal:host-gateway; fi
  docker run -d --restart=unless-stopped --name "$relay" --network "$network" \
    --network-alias bc-woo-callback.test --read-only --cap-drop ALL "$@" \
    --security-opt=no-new-privileges --log-driver none \
    --user "$(id -u):$(id -g)" --sysctl net.ipv4.ip_unprivileged_port_start=0 \
    --label "$label=$owner" \
    -v "$PWD/relay.mjs:/run/relay/relay.mjs:ro" \
    -v "$tls/server.key:/run/relay/server.key:ro" \
    -v "$tls/server.pem:/run/relay/server.pem:ro" \
    node:24-bookworm-slim node /run/relay/relay.mjs "$port"
fi
code=$(docker exec -i -u www-data "$wp" curl --retry 3 --retry-all-errors -sS --max-time 5 \
  --cacert /dev/stdin -o /dev/null -w '%{http_code}' \
  https://bc-woo-callback.test/api/sales-channels/woocommerce/authorize/callback < "$tls/server.pem")
[ "$code" = 405 ] || { echo "Unexpected TLS test status $code." >&2; exit 1; }

# Install the pinned certificate before enabling the plugin on the next request.
install_file() {
  docker exec -i -u www-data "$wp" sh -ec '
    cd /var/www/html/wp-content
    mkdir -p mu-plugins/bigcapital-auth-local
    cd mu-plugins
    if [ ! -e "$1" ]; then
      tmp=$(mktemp .bigcapital-auth.XXXXXXXX)
      cat > "$tmp"
      chmod 644 "$tmp"
      mv "$tmp" "$1"
    fi
  ' sh "$1" < "$2"
}
install_file "$cert" "$tls/server.pem"
install_file "$plugin" "$plugin"
echo "Private WooCommerce relay ready for $wp on $network, forwarding to API port $port."
