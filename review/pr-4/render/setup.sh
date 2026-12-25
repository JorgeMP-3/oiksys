set -e
mkdir -p /srv/work/render && cd /srv/work/render
cp -r /srv/oiksys/devkit/ui ./ui
cp /srv/oiksys/ejemplo/pnpm-workspace.yaml . 2>/dev/null || true
cat > package.json <<'J'
{ "name": "probe", "private": true, "type": "module",
  "dependencies": { "clsx": "2.1.1", "lucide-react": "0.469.0", "radix-ui": "1.8.1", "react": "19.3.1", "react-dom": "19.3.1", "tailwind-merge": "3.4.0", "lit-html": "3.3.1" },
  "devDependencies": { "@tailwindcss/vite": "4.1.17", "tailwindcss": "4.1.17", "vite": "7.3.2" } }
J
cat pnpm-workspace.yaml || true
pnpm install 2>&1 | tail -4
for p in lit-html preact @hotwired/turbo htmx.org swup @awesome.me/webawesome @shoelace-style/shoelace basecoat-css @mantine/core react-aria-components @base-ui-components/react @base-ui/react; do
  node -e '
  const p=process.argv[1]; fetch("https://registry.npmjs.org/"+p.replace("/","%2f")).then(r=>r.json()).then(d=>{ if(!d.time) return console.log(p,"no existe"); const lim=Date.now()-14*864e5; const v=Object.entries(d.time).filter(([k,t])=>/^\d+\.\d+\.\d+$/.test(k)&&Date.parse(t)<lim).sort((a,b)=>Date.parse(b[1])-Date.parse(a[1]))[0]; console.log(p, "latest", d["dist-tags"].latest, "| ≥14 días:", v?.[0], v?.[1]?.slice(0,10), "|", d.license); })' "$p"
done
