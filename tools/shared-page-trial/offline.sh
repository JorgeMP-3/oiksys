#!/usr/bin/env bash
# Called inside the disposable box. Even the positive DNS control stays here.
set -eu
if [ "$#" = 0 ]; then
  exec unshare --mount --net --fork bash "$0" isolated
fi
ip link set lo up
printf 'nameserver 127.0.0.1\noptions attempts:1 timeout:1\n' > /srv/isolated-resolver
mount --bind /srv/isolated-resolver /etc/resolv.conf
exec node check.mjs
