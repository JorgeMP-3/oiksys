#!/bin/sh
# ./show --look: the browser and who uses it, in the same turn of the machine.
ticket=look-$$
node browser.mjs "$ticket" &
exec node show.mjs --ticket "$ticket" --look "$1"
