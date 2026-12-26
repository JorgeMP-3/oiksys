#!/bin/bash
# The site folder as the installer writes it (deploy/server/oiksys, "site.json"), with an invented company.
set -eu
S=/srv/day/site; mkdir -p $S/public/brand
cp /srv/product/deploy/server/roles.json $S/roles.json; touch $S/theme.css; echo '{"items":[]}' > $S/news.json
echo '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8"/></svg>' | tee $S/public/brand/logo.svg > $S/public/brand/favicon.svg
cat > $S/site.json <<'J'
{"title":"{company} {MARCA}","issuesEnabled":false,"installation":{"origin":"https://gestoria.example","login":"https://cuentas.gestoria.example","name":"Gestoría inventada","logo":"/brand/logo.svg","theme":"oiksys","secondFactor":false}}
J
