#!/bin/sh
# The kit, inside the container. `crear` also leaves the packages of the page in place, without the network.
[ "$1" = crear ] || exec node /srv/kit/bin/devkit.mjs "$@"
shift
exec node /srv/app/create.mjs "$@"
