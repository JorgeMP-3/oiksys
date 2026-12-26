// Shared by the portal and the connector. Report every affected file, even when the first one is a whole bundle.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";

export const retired = [
  "/brand/nexo/simbolo-nexo.svg", "/brand/nexo/logo-nexo-horizontal.svg",
  "/brand/oiksys/logo-oiksys-horizontal.svg", "/brand/rubik-latin-variable.woff2",
];

// A recoloured mark in a screenshot or a video poster has no searchable path or colour. Review the picture
// (or play the video) before adding its SHA-256 here. Never regenerate this list from a build. A different
// encoding also needs review. The same bytes may be served at several addresses.
const reviewed = new Map([
  // The three blue pieces, including the copies at /brand/ and /_frame/v1/brand/.
  ["2f88f3fc7d40c4bb3a760894f4093390637567e713f5af0e3fbd6cd696aed5a4", "Apple touch icon"],
  ["fe0074aa1d874c5975e94875933a850473bb6d034e953d84e9253b5e3b347db1", "32 px tab icon"],
  ["6b2bd6ab2d91b8392d236146ccf7e01af12cfa028933b3f1bafad52d62e65c51", "192 px app icon"],
  ["da03b0acfad40cc9c04a741d20bed500ffa97b462b8e1c17a69ef8e640397e0a", "512 px app icon"],
  ["146eb781de2cddf85a4f1d5f36645ce543c7df69a15159fc129236a300d50928", "Maskable app icon"],
  ["472e1cf310edccf553717623c774c3b74e73c33c93063fa49c774a61e2df50ac", "Example company, green touch icon"],
  ["3bea6d9e3fd6f730267e59f595489d6e64f0177f0f3218df132239407bebf5df", "Example company, green tab icon"],
  // The clinic's own mark, a paw on plum, viewed one by one on 2026-12-25.
  ["c1440b34553d546c0b8d7d30439094b1e8f0499c60c4bacbc800cff4b312f9fb", "Clinic, touch icon"],
  ["f359bb577cc2bf9ec6bd60241c3a2a771109879a7eb64d7d1ae29dfe27c76cf2", "Clinic, tab icon"],
  ["6fb6f782f72e2dbc2372be6b066b23b9943a87c038078f6b4d89e88aced6f39b", "Clinic, tab icon as a drawing"],
  ["78e8dfe73f71a26a31428804ff747bbca414cd3a9ff059512ba5f47288a8b4ae", "Clinic, 192 px app icon"],
  ["b436e3ea3d675a583fcac28ab7be2baf4b85acd25337e80f819f1d0f581be39b", "Clinic, 512 px app icon"],
  ["e7914c86a11a55876e9a40fc1e40170c74499b3816b2ebbf61325fad50c9138d", "Clinic, maskable app icon"],
  ["3fcb46435498fd8bc9af9207487cf9a255c734c6d788d5d27f92dedd4b5eea15", "Example tool on desktop"],
  ["9876af9dc48a9d1cd02395bdd165a50d9aff1f71b2efd5df7bc2fba0eba45601", "Example tool on mobile"],
  // The screenshots of the installer's guide (docs/images/install/), viewed one by one on 2026-12-25 by the agent that
  // coordinates integration: only the blue design.
  ["0f0932d225ee4174137b423f32983fe58cc5c960c7d522fbd07489b7e4ece785", "install/owner.png"],
  ["52044ee3a9045f45ceed0082dd39a3c295ca82b942f0f99bad74fcdc0f5af788", "install/employee.png"],
  ["bf2468d93a5dd2eb0560d0583832ac5ecb7302961a7664398951c6f1334a438f", "install/guest.png (also failed-update.png, rolled-back.png)"],
  ["9ddc6de53149ed4620ab59d87f15c6f5f49ba25f21797ba63b1d131b72f12d1c", "install/login.png (also signed-out.png)"],
  ["f0edb3659347c0d4cbe0bdb5332c6b532ab063cded22708c38b71e3d479ff7a5", "install/removed.png"],
  ["5340f1343efe0ffa8049f795030ea8a22520bd6fc8106d7d2bd5b0bf08951bc2", "install/restarted.png"],
  ["2bb608fc8b33fcb414c7f7bf9c53fde7551af22f4c9228ca552bb3fd6e5b5967", "install/source.png"],
  ["0b21f103dc86ffa651ca01f348c0ac10b5307191178b5824799f745aaf81d84d", "install/updated.png"],
  // Workshop screenshots from tools/start.test.mjs, reviewed in both modes with the OikSys theme.
  ["5d0a8555733d5b61fc34048464b925e86f5a1d5bee6e91817f5392ddb365b8d9", "workshop-admin-desktop-dark.png"],
  ["8f07528b8f3cc8c47b317ec985e14bf0c779c8556abb21e283d18c89c54661de", "workshop-admin-desktop-light.png"],
  ["bceb98bb411a08d8c95744f097f9eb4b286b304feea502d5cce6a326ee171376", "workshop-admin-phone-dark.png"],
  ["719c4646969fb37b131744215e0b0cdacade3155c5272eea2086a2872ffd93f5", "workshop-admin-phone-light.png"],
  ["902f84eaf2ae0b7f26e93a18b4ccf23e611a864971e12285eca19c4affc185b9", "workshop-employee-desktop-dark.png"],
  ["e64a7fbc8e09af0dcec8f6f48c4eee426f58cfead2264e278f1f7f895c2463fc", "workshop-employee-desktop-light.png"],
  ["a2ff3a2cd96f2ce8d1d5f382f1b201e5fcb002b618cded1f8611529ffd39f2f4", "workshop-employee-phone-dark.png"],
  ["7d474432cf68acac5f0710cc2984dff0104d50e1c934f600b7bf1a725dc150ef", "workshop-employee-phone-light.png"],
  ["69823397b8efca8059f827c8b54f7c6fef3710814aa798869cee3dc335f82bad", "workshop-guest-desktop-dark.png"],
  ["e0ba1a02c33728f92fcf2aecb0f60e74c585410256777667523a42ec820ac804", "workshop-guest-desktop-light.png"],
  ["7fa25244468342f2adaf2b367603732af982b858be2dd86191c136b5a477633a", "workshop-guest-phone-dark.png"],
  ["b4146127300c98ae48709cbf73751b8f1ef055d7fc83d45895cd626bad71a213", "workshop-guest-phone-light.png"],
  ["e481e37eef04c69d6871275a5aa801df0a4d4003adc7be3bdcfedaea3c9830fa", "workshop-owner-desktop-dark.png"],
  ["1b197411ca537866ee98df33f31d6a6772080038c7c27b4a330ccff46f68383c", "workshop-owner-desktop-light.png"],
  ["2df6166676e7d5b2388fc58e23523ac8b9151820b3df719224ba1c7465e0a486", "workshop-owner-phone-dark.png"],
  ["89d08d1ea5990a2f4fe26973ad90fb1e47984f5ff3c4ffcc6e2e43596260c88a", "workshop-owner-phone-light.png"],
  // The blue designs and the reference screens in the interface study.
  ["44853790f413d549d878f5d5c315dd8800eeedd143a3d789bf9ed4ffe7d4c2b6", "interface-plan/clients-computer.png"],
  ["aaba2fccacfcd65ca807d932775865448e8554c83455ab9f96106b30986b5ba5", "interface-plan/map.png"],
  ["5cc65a724b4026fbdf76a8fd9cb0435da3546b1a5d5d00672fa49831d7ffb512", "interface-plan/phone-two-companies.png"],
  ["a303268e9a4ddee7afbf195fb9e7499c6f384367bc0e16151538edf25e41b1f8", "interface-proposal/computer.png"],
  ["d305140b3a16720e2a735d46c4c27883f49ebd86e9510a18af63109a251ff5f9", "interface-proposal/phone.png"],
  ["0520c119ca2ea074369c3f902cc787255927e5b40784e45f6594559917f574ea", "interface-research/orca-loading.png"],
  ["0c9b9ab4bcb55aedb6b02cb3a04a48ea78180fac626ab54cb56a1e8914ea85bc", "interface-research/orca-page-frame.png"],
  ["248e84d94b74204a931d78c8af049aa68f1e9357dcddaea9b1ee57989de750e7", "interface-research/orca-palette.png"],
  ["19e598fe339b8a69c6d0fdb9eda830d82ea0a2e5a8c9cb7ab110ada7530f83cf", "interface-research/sketch-computer.png"],
  ["1326b085e231ecc11caf7894bacee582b9c4f1cf5f5a7682519e5e768b201cd5", "interface-research/today-and-sketch-phone.png"],
  ["72c367e9add14be0f6c5adfc59b4f1152539f47e4533820d67aa6e657f5390fb", "Synthetic guide poster"],
  ["96f10c01bc2bec467c3631f2f9906aacfffa657c014df6167ac4c832dc4a736b", "Synthetic guide recording"],
  ["e3a28eade21a900c7155a247757f4b2834c07bb7ef07ad7efa55cebaac1e8f5e", "Archivo"],
  ["18be452724bfdc236c074ca94a249a7f41a86752c7d04ab258ce9ed5651f6a7e", "JetBrains Mono"],
  // The connector's consent page, its four cases in both modes. Looked at one by one on 2026-12-25: only the blue design.
  ["aaa88830eff062ad039ad9fa3e7a4c1dcdac151dbac35c2bb43bdf89e8ee1ee0", "consent-page-computer.png"],
  ["278697a2d743c97f1374dc81352161e21d0f0b35d49b8e517974be85cb72fdb0", "consent-page-phone.png"],
]);

// The full-size symbol has a different coordinate system from the two horizontal lockups.
const mark = /213\.2[\s,]+0[\s,]+227\.3[\s,]*-0?\.1\b|789\.5[\s,]+0[\s,]+842[\s,]*-0?\.5\b/;
const colours = /#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})\b|(?:rgb|hsl)a?\([\d.,%\s/+-]+(?:deg[\d.,%\s/+-]+)?\)/gi;

function warm(value) {
  let channels;
  if (value.startsWith("#")) {
    const hex = value.length <= 5 ? value.slice(1).replace(/./g, "$&$&") : value.slice(1);
    channels = Buffer.from(hex, "hex");
  } else {
    const parts = value.slice(value.indexOf("(") + 1).trim().split(/[,\s/]+/);
    if (/^hsl/i.test(value)) {
      const [h, s, l] = parts.map(parseFloat);
      return h >= 16 && h <= 60 && 2 * Math.min(l, 100 - l) * s / 100 >= 3;
    }
    channels = parts.map(p => parseFloat(p) * (p.endsWith("%") ? 2.55 : 1));
  }
  // Orange through yellow (hue 16–60°), including the workshop's dark brown and pale paper. Ignore
  // near-greys with less than 8/255 chroma. In this sector red is the maximum and blue the minimum.
  const [r, g, b] = channels;
  return r >= g && r - b >= 8 && 60 * (g - b) >= 16 * (r - b);
}

// Only colour declarations copied from the installation and still scoped to its explicit opt-in theme.
// The shell build adds a selector to that same rule. Never exempt a file or a colour globally.
export function companyRules(theme) {
  const rules = new Set();
  const normal = text => text.replace(/\s+/g, "");
  const scoped = /(?:^|(?<=[{}]))\s*:root(?:\[data-ok-look="next"\])?\[data-ok-theme="company"\](?:\[data-ok-mode="dark"\])?\s*\{([^{}]*)\}/g;
  for (const [, body] of theme.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(scoped)) rules.add(normal(body));
  return css => css.replace(scoped, (rule, body) => rules.has(normal(body)) ? "" : rule);
}

export function previousLook(file, bytes, withoutCompany = text => text) {
  const found = new Set();
  if (/rubik/i.test(file)) found.add("Rubik");
  if (reviewed.has(createHash("sha256").update(bytes).digest("hex"))) return [...found];
  if (bytes.includes(0) || /\.(?:png|webp|jpe?g|gif|ico|avif|mp4|webm|mov|woff2?|ttf|otf)$/i.test(file)) found.add("unreviewed media or font");
  else {
    const text = bytes.toString();
    if (mark.test(text)) found.add("retired symbol");
    if (/rubik/i.test(text)) found.add("Rubik");
    if (/data:(?:image|video|font)\//i.test(text)) found.add("unreviewed inline media");
    // Technical paths, schema names, identifiers and CSS properties containing nexo remain valid.
    const markup = text.replaceAll('\\"', '"');
    const visible = /(?:>|(?:aria-label|alt|title)=["']|"(?:short_name|name)"\s*:\s*")[^<>"'\n]{0,160}(?<![\w/.-])Nexo(?![\w/.-])/i;
    // The installer and the connector also return HTML from Python.
    const page = /\.(?:html|svg|json|webmanifest)$/i.test(file) || (file.endsWith(".py") && /<html\b/i.test(markup));
    if (page && visible.test(markup)) found.add("visible Nexo");
    let style = text.replace(/\/\*[\s\S]*?\*\//g, "");
    if (file.endsWith(".css")) style = withoutCompany(style);
    // Warning ink and its matching background, in the frame and the module's equivalent tokens.
    // The same colours on a button must fail.
    style = style.replace(/(^|[;{])\s*--o[kx]-warn\s*:\s*#(?:a04000|ffb070)\s*(?=[;}])/gi, "$1");
    style = style.replace(/(^|[;{])\s*--o[kx]-warn-soft\s*:\s*#(?:fff0e5|3a2410)\s*(?=[;}])/gi, "$1");
    if (/(?:[:=]\s*["']?)(?:yellow|gold|orange|darkorange|goldenrod)\s*(?=[;}"'])/i.test(style)) found.add("named orange or yellow");
    for (const { 0: value, index } of style.matchAll(colours)) {
      // Short issue numbers in prose and comments are not CSS colours.
      if (/^#\d{3,4}$/.test(value) && !/\.(css|svg)$/.test(file) && !/[:="']\s*$/.test(style.slice(Math.max(0, index - 12), index))) continue;
      if (warm(value)) found.add(value);
    }
  }
  return [...found];
}

export async function inspectTree(directory, withoutCompany) {
  const files = new Map(), problems = [];
  for (const entry of await readdir(directory, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name), file = relative(directory, path);
    const bytes = await readFile(path);
    files.set(file, bytes);
    const found = previousLook(file, bytes, withoutCompany);
    if (found.length) problems.push(`${file}: ${found.join(", ")}`);
  }
  return { files, problems };
}
