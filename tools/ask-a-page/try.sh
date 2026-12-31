#!/bin/sh
# Tries the whole place in a browser, at its real address (place/try*.mjs). It leaves nothing behind.
box=$(incus list -c n -f csv | grep -E '^oiksys-ask-a-page-[0-9]{8}$' | sort | tail -1)
# The first two use the browser of the place, and the others open one of their own, one after the other.
exec box turn incus exec "$box" --user 1000 --group 1001 --env HOME=/home/ubuntu --env "TRY_PICTURES=$TRY_PICTURES" --cwd /srv/app -- timeout 280 sh -c '
  (node try-complete.mjs && node try-clients.mjs) & first=$!
  node try-frame.mjs && node try.mjs; code=$?
  wait $first && [ $code = 0 ] && echo "✔ all of it"' < /dev/null
