#!/usr/bin/env bash
# Sets up the drift API on an Ubuntu 24.04 server. Safe to run again.
#
#   sudo git clone https://github.com/Akshat6111/SamudraRaksha.git /opt/samudraraksha
#   sudo bash /opt/samudraraksha/deploy/oracle/setup.sh api.samudraraksha.tech
#
# It holds no secrets. Those are typed into /etc/samudraraksha/api.env on the server.
# Later code updates go through deploy.sh, not this script.
set -euo pipefail

REPO=/opt/samudraraksha
VENV=/opt/samudraraksha-venv
ENV_FILE=/etc/samudraraksha/api.env
SERVICE=samudraraksha-api
FILES=$REPO/deploy/oracle
export DEBIAN_FRONTEND=noninteractive

say() { printf '\n== %s\n' "$1"; }
die() { echo "setup: $1" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "run with sudo"
domain=${1:-}
[[ $domain =~ ^[a-z0-9][a-z0-9.-]+\.[a-z]+$ ]] || die "give the API's domain name"
[[ -d $REPO/.git ]] || die "clone the repository to $REPO first"
# password logins are switched off below, so a key must be there already
login=${SUDO_USER:-ubuntu}
[[ -s $(getent passwd "$login" | cut -d: -f6)/.ssh/authorized_keys ]] ||
  die "$login has no SSH key; stopping before passwords are switched off"

say "packages"
apt-get update -q
apt-get install -y -q python3.12-venv libgomp1 git curl gpg apt-transport-https \
  iptables-persistent nftables fail2ban python3-systemd unattended-upgrades

if ! command -v caddy >/dev/null; then
  say "Caddy, from its own package list"
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key |
    gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt \
    >/etc/apt/sources.list.d/caddy-stable.list
  chmod o+r /usr/share/keyrings/caddy-stable-archive-keyring.gpg \
    /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -q
  apt-get install -y -q caddy
fi

say "swap (small servers only)"
memory_kb=$(awk '/^MemTotal/ {print $2}' /proc/meminfo)
if ((memory_kb < 1500000)) && [[ ! -e /swapfile ]]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >>/etc/fstab
fi

say "firewall: open the web ports"
# Oracle's image rejects everything but SSH, so the new rules go at the top of the list
for port in 80 443; do
  iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null ||
    iptables -I INPUT -p tcp --dport "$port" -j ACCEPT
done
netfilter-persistent save

say "SSH: keys only"
# sshd keeps the first value it reads, so this file's name must sort first
install -m 644 "$FILES/sshd.conf" /etc/ssh/sshd_config.d/00-samudraraksha.conf
sshd -t
systemctl try-reload-or-restart ssh

say "fail2ban and automatic security updates"
install -m 644 "$FILES/fail2ban.local" /etc/fail2ban/jail.d/samudraraksha.local
systemctl enable fail2ban
systemctl restart fail2ban
printf '%s\n' 'APT::Periodic::Update-Package-Lists "1";' 'APT::Periodic::Unattended-Upgrade "1";' \
  >/etc/apt/apt.conf.d/20auto-upgrades

say "the API"
id samudra >/dev/null 2>&1 ||
  useradd --system --no-create-home --shell /usr/sbin/nologin samudra
[[ -d $VENV ]] || python3.12 -m venv "$VENV"
"$VENV/bin/pip" install -q -r "$REPO/api/requirements.txt"
if [[ ! -e $ENV_FILE ]]; then
  install -d -m 755 "$(dirname "$ENV_FILE")"
  printf "%s=''\n" SUPABASE_URL SUPABASE_SECRET_KEY DATABASE_URL |
    install -m 600 /dev/stdin "$ENV_FILE"
fi
install -m 644 "$FILES/$SERVICE.service" "/etc/systemd/system/$SERVICE.service"
install -m 644 "$FILES/results-cache.conf" /etc/tmpfiles.d/samudraraksha.conf
systemctl daemon-reload
systemctl enable "$SERVICE"

say "HTTPS for $domain"
sed "s/API_DOMAIN/$domain/" "$FILES/Caddyfile" >/etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile
systemctl enable caddy
systemctl restart caddy

if grep -q "=''\$" "$ENV_FILE"; then
  say "almost done"
  echo "Fill in the three values:   sudoedit $ENV_FILE"
  echo "Then start the API:         sudo systemctl restart $SERVICE"
else
  systemctl restart "$SERVICE"
  say "done"
fi
