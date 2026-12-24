// One vignette per application: what it does, in three gestures. The SVG is painted already in its final state. Only
// the posters of Guías with no video use them, still; Aplicaciones has src/art/.
const svg=(id,body)=>`<svg class="vg vg-${id}" viewBox="0 0 240 150" aria-hidden="true" focusable="false">${body}</svg>`;
const card=(x,y,w,h,cls='')=>`<rect class="vg-card${cls?' '+cls:''}" x="${x}" y="${y}" width="${w}" height="${h}" rx="4"/>`;
const bar=(x,y,w,cls='vg-bar')=>`<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="5" rx="2.5"/>`;
const check=(cx,cy,cls='vg-check')=>`<g class="${cls}"><circle class="vg-y" cx="${cx}" cy="${cy}" r="8"/><path class="vg-tick" d="M${cx-4} ${cy}l2.8 2.8 5-5.6"/></g>`;
const photo=(x,y,w,h)=>`<rect class="vg-frame" x="${x}" y="${y}" width="${w}" height="${h}" rx="4"/><rect class="vg-y20" x="${x+4}" y="${y+4}" width="${w-8}" height="${h-8}" rx="2"/><circle class="vg-y" cx="${x+w/2}" cy="${y+h/2}" r="${Math.min(w,h)/6}"/>`;

export const vignettes={
  webs:svg('webs',`
    ${card(12,26,100,94)}${card(128,26,100,94,'vg-card-on')}
    ${bar(22,36,44)}${bar(138,36,44,'vg-ink')}
    ${photo(22,52,80,44)}${photo(138,52,80,44)}
    ${bar(22,106,55)}${bar(138,106,55)}${check(213,119)}`),
  // A task moves along the board and is done.
  plane:svg('plane',`
    ${[14,88,162].map(x=>`<rect class="vg-soft" x="${x}" y="16" width="64" height="118" rx="8"/>${bar(x+8,25,26)}`).join('')}
    ${card(22,38,48,20)}${card(96,38,48,20)}${card(170,38,48,20)}${card(170,64,48,20)}
    <g class="vg-move">${card(22,64,48,20,'vg-card-on')}${bar(28,71.5,24,'vg-y')}</g>
    ${check(214,100)}`),
  // All its formats come out of one piece.
  grapheus:svg('grapheus',`
    <path class="vg-link" d="M80 70C100 70 104 42 118 42M80 76H118M80 82C100 82 104 112 118 112"/>
    <rect class="vg-card vg-card-on" x="18" y="34" width="62" height="82" rx="6"/>${photo(25,41,48,48)}${bar(25,97,34)}${bar(25,106,22)}
    <g class="vg-f vg-f1">${photo(122,20,44,44)}<text class="vg-txt" x="144" y="76">1:1</text></g>
    <g class="vg-f vg-f2">${photo(184,14,34,60)}<text class="vg-txt" x="201" y="86">9:16</text></g>
    <g class="vg-f vg-f3">${photo(122,92,72,40)}<text class="vg-txt" x="213" y="116">16:9</text></g>`),
  // The bars grow, the trend is drawn and the last value is marked.
  analysis:svg('analysis',`
    <path class="vg-axis" d="M24 126H222M24 126V18"/>
    ${[[38,38],[70,62],[102,50],[134,80],[166,98]].map(([x,h],i)=>`<rect class="vg-col${i===4?' vg-y':''}" x="${x}" y="${126-h}" width="20" height="${h}" rx="3"/>`).join('')}
    <polyline class="vg-trend" pathLength="1" points="48,80 80,56 112,68 144,38 176,20"/>
    <g class="vg-dot"><circle class="vg-y20" cx="176" cy="20" r="10"/><circle class="vg-ink" cx="176" cy="20" r="4"/></g>`),
  // Your assistant connects to Plane and a new task appears.
  mcp:svg('mcp',`
    <rect class="vg-card" x="12" y="36" width="82" height="52" rx="12"/><path class="vg-card" d="M30 88l-6 12 16-12z"/>${bar(24,50,58)}${bar(24,62,42)}${bar(24,74,50)}
    <text class="vg-txt" x="53" y="118">Tu asistente</text>
    <path class="vg-wire" pathLength="1" d="M96 62H146"/>
    <g class="vg-plug"><rect class="vg-nexo" x="106" y="51" width="30" height="22" rx="6"/><text class="vg-tag" x="121" y="66">MCP</text></g>
    <rect class="vg-core" x="148" y="18" width="80" height="112" rx="10"/><text class="vg-label" x="188" y="36">Plane</text>
    ${card(158,46,60,16)}${card(158,68,60,16)}
    <g class="vg-new">${card(158,90,60,16,'vg-card-on')}${bar(164,95.5,30,'vg-y')}</g>`),
  // A message goes out signed by an agent and reaches its mailbox.
  correo:svg('correo',`
    <g class="vg-env"><rect class="vg-card vg-card-on" x="22" y="40" width="86" height="58" rx="6"/><path class="vg-flap" d="M24 42l41 30 41-30"/></g>
    <g class="vg-badge"><rect class="vg-nexo" x="42" y="104" width="62" height="20" rx="10"/><text class="vg-tag" x="73" y="118">Agente</text></g>
    <path class="vg-wire" pathLength="1" d="M112 69H140"/>
    <rect class="vg-soft" x="146" y="22" width="80" height="106" rx="10"/>
    <g class="vg-new"><rect class="vg-y20" x="154" y="32" width="64" height="22" rx="4"/>${bar(160,40.5,40,'vg-ink')}</g>
    ${card(154,60,64,22)}${card(154,88,64,22)}`),
  // An old campaign comes out of the archive to be read, without touching it.
  clickup:svg('clickup',`
    <g class="vg-folder"><path class="vg-card vg-card-on" d="M86 30h22l6 6h40a4 4 0 0 1 4 4v44H86z"/>${bar(96,48,40)}${bar(96,58,28)}</g>
    <rect class="vg-frame" x="70" y="74" width="100" height="56" rx="6"/><rect class="vg-lid" x="62" y="66" width="116" height="16" rx="4"/>${bar(104,98,32,'vg-bar')}
    <g class="vg-eye"><path class="vg-eye-line" d="M182 44c8-12 30-12 38 0-8 12-30 12-38 0z"/><circle class="vg-ink" cx="201" cy="44" r="5"/><text class="vg-txt" x="201" y="72">Solo leer</text></g>`),
  // The key goes in and the padlock closes.
  vault:svg('vault',`
    <g class="vg-shackle"><path class="vg-shackle-line" d="M100 70V52a20 20 0 0 1 40 0v18"/></g>
    <rect class="vg-card vg-card-on" x="84" y="66" width="72" height="58" rx="10"/><circle class="vg-ink" cx="120" cy="90" r="6"/><rect class="vg-ink" x="117.5" y="92" width="5" height="14" rx="2"/>
    <g class="vg-key"><circle class="vg-keyring" cx="30" cy="95" r="9"/><path class="vg-keyline" d="M39 95H66M58 95v7M64 95v5"/></g>
    ${check(184,58)}`),
  // The issue is sent and appears in your list as sent.
  issues:svg('issues',`
    <g class="vg-ticket"><path class="vg-card vg-card-on" d="M20 42h84a4 4 0 0 1 4 4v12a8 8 0 0 0 0 16v12a4 4 0 0 1-4 4H20a4 4 0 0 1-4-4V74a8 8 0 0 0 0-16V46a4 4 0 0 1 4-4z"/>${bar(30,56,52,'vg-ink')}${bar(30,68,38)}${bar(30,78,46)}</g>
    <path class="vg-wire" pathLength="1" d="M114 66H140"/>
    <rect class="vg-soft" x="146" y="20" width="80" height="110" rx="10"/>
    <g class="vg-new">${card(154,30,64,26,'vg-card-on')}${bar(160,36,36,'vg-ink')}<rect class="vg-pill" x="160" y="45" width="34" height="7" rx="3.5"/></g>
    ${card(154,62,64,26)}${card(154,94,64,26)}`),
};
