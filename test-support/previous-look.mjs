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
  ["3fcb46435498fd8bc9af9207487cf9a255c734c6d788d5d27f92dedd4b5eea15", "Example tool on desktop"],
  ["9876af9dc48a9d1cd02395bdd165a50d9aff1f71b2efd5df7bc2fba0eba45601", "Example tool on mobile"],
  // The screenshots of the installer's guide (docs/images/install/), viewed one by one on 2026-12-25 by the agent that
  // coordinates integration: only the blue design.
  ["0f0932d225ee4174137b423f32983fe58cc5c960c7d522fbd07489b7e4ece785", "install/owner.png"],
  ["52044ee3a9045f45ceed0082dd39a3c295ca82b942f0f99bad74fcdc0f5af788", "install/employee.png"],
  ["bf2468d93a5dd2eb0560d0583832ac5ecb7302961a7664398951c6f1334a438f", "install/guest.png"],
  ["9ddc6de53149ed4620ab59d87f15c6f5f49ba25f21797ba63b1d131b72f12d1c", "install/login.png"],
  ["f0edb3659347c0d4cbe0bdb5332c6b532ab063cded22708c38b71e3d479ff7a5", "install/removed.png"],
  ["5340f1343efe0ffa8049f795030ea8a22520bd6fc8106d7d2bd5b0bf08951bc2", "install/restarted.png"],
  ["2bb608fc8b33fcb414c7f7bf9c53fde7551af22f4c9228ca552bb3fd6e5b5967", "install/source.png"],
  ["0b21f103dc86ffa651ca01f348c0ac10b5307191178b5824799f745aaf81d84d", "install/updated.png"],
  // Workshop screenshots from tools/start.test.mjs, reviewed in both modes with the OikSys theme.
  ["e3d63afc24888799318f8e659d035c80eb24f42d43c29b8695d588f1ca0c2e75", "workshop-admin-desktop-dark.png"],
  ["ad06ff6bb583cdcc36aa086b1491c95b7b1bf0c3ba14beba25cb201f5f69a782", "workshop-admin-desktop-light.png"],
  ["a0fd156ffffd5ff86aaddd2cf9d7128fde65d0cc2d9a98f663a85c639197b72e", "workshop-admin-phone-dark.png"],
  ["69edb41cad7ecd8280ff4546999e7df562909fdcdcc42517f87b2601d45186e9", "workshop-admin-phone-light.png"],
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
  // The screens of the record of the agents, the page of a client, the proposals, the texts an agent leaves and the programs of outside,
  // looked at on 2026-12-31 by the agent that joins in integration: only the blue design, in light and dark.
  ["a12fe31afba05044cbdcfa0df77a9dc088d81eb1fc375ce0fa7dfa19f305ab7e", "agent-record/everybody-computer-light.png"],
  ["ddb4dd3e51c11e9ec92636f5892a4e4ec1dc26b9c5e28728690356649bf02e5e", "agent-record/everybody-wide-dark.png"],
  ["a1995f7e09f2185eebbf5f484b36f96eea75f622ed14d6d9e3476066d7c69217", "agent-record/one-computer-light.png"],
  ["2c6e331d10426c8058475c84a73d7ba0fda3972efeeda75a64953f789e1036ba", "agent-record/own-phone-dark.png"],
  ["afeb2977fef6052f1799bc6ecd8f120259d685c0aa8f4ed6ffe50b68414ca895", "client-page/computer-light.png"],
  ["3b595ea82d3cd7a9f085763cec6da06c9b5df58d4979e93c80e5ac486147eee9", "client-page/laptop-dark.png"],
  ["a0a258bd364b4773fa0a0c9e4df82c4d254e01afce2cf8d0c8266724c43037f2", "one-yes/finish-computer-light.png"],
  ["ef3f1195517b7827b5770230cdf1e962394361a62b3adcb65b038d3d4e39a7a7", "one-yes/half-computer-light.png"],
  ["64b5d4117b4640c2eda59547680adc35dd1ceb3e5c58983ece87fb8582da4139", "one-yes/half-phone-dark.png"],
  ["dac9b78f8325613216d13f4b87767fd20f8c73c9cea125d0f34c920baaa79d20", "one-yes/hand-phone-dark.png"],
  ["c3e401ad856c67e25a6042a46b4c1e1a9c01bb211294e9441439a0d0728ff147", "one-yes/move-computer-dark.png"],
  ["b6e05e9bb8f4ce067abcfb1a7aa271eb3f70a43fb360a5fdd2ba819feb2bc4da", "one-yes/moved-computer-light.png"],
  ["d4eb56138b0f696c771ae0d22697d2a1e4267b2f5665f1c8d0623b1a537457fd", "one-yes/moved-phone-dark.png"],
  ["fe434c42e39bc915da74dd6ce448b7bc6881db2627bd006a1fe117e943d148e4", "one-yes/move-phone-light.png"],
  ["3abb3c1248752e5990d0dc1fcf9199c2aad59f8e26109b00e7d732b36ebeb15b", "one-yes/overlap-computer-dark.png"],
  ["5441f77c961bcd15cd89dfc53abc154546c30a1b84731161cfc17d6871f30cc1", "one-yes/overlap-phone-light.png"],
  ["7485d694de14e7f91bac65e41bfc004501aff37fc2efe6813341aa0039929f07", "one-yes/read-computer-dark.png"],
  ["9cfe42690eb2479976b48caf5f04b13884783912270ea972bcf2e079e502b7d2", "one-yes/read-phone-dark.png"],
  ["feb58bbfc15cbb1e9c9eeba4658bd8c067a6f14f6d8c028adc3dfa720205e9b4", "one-yes/taken-computer-light.png"],
  ["62b2ecdac215ed7302a8ecdbe20db0d01f8450e73e112d8918cb74ea0a76dd15", "one-yes/taken-phone-dark.png"],
  ["ba738806a68e0cb5e85bc42b72e3253dec2ccc04f72ed76ba3bbbec0a64283e3", "one-yes/ten-clients-wide-dark.png"],
  ["29b0b0b90b2f657018c213b1cb23a640d995bd32e65c6fc11eca73a45390ed14", "outside-program/message-everybody-1280-dark.png"],
  ["9d62822d62fa36746e901d60f3426fa822327049ff7ca171f13de6a25aaec09b", "outside-program/message-everybody-1440-light.png"],
  ["06ac0659429dabf70899b7bdc80cfbff9bdb1b98a691e47b09034477c65deec2", "outside-program/message-everybody-3440-dark.png"],
  ["7aa9379c3ff9c873f6ef08c1b16dfd0f0832163a7b533cf660d0f5ab33a1c8f0", "outside-program/message-everybody-390-dark.png"],
  ["07869675e1995e010bb492dd121bb4fcb95c6cc5519c3d9d05e4eea0a56add69", "outside-program/message-unknown-1440-dark.png"],
  ["ea7c1945648f8f2be76a7515ebb59588c1e619a8ec00a80c440d7a75eb014310", "outside-program/programs-back-1440-dark.png"],
  ["338d309b5eda594698641771a5260dd4735db310330d561efcd0b04b09e05889", "outside-program/programs-changed-1440-light.png"],
  ["d4684026c73047e8e581e033d4cb3636353cbf47ceb74fc3df35e2ab117446fb", "outside-program/programs-changed-3440-dark.png"],
  ["b0f4f0a504b12c0e4749fe80db75071f7f200307519bb85a891ba251f2ea76b6", "outside-program/programs-changed-390-light.png"],
  ["963bb597247e30ce633c7fc9c5358cb44f7ce364f7708f1fed51c525bf0b4e46", "outside-program/programs-offs-1440-dark.png"],
  ["e83e1d05aed74326870281cf1104f0624b79e521eaaa53e00c5b0bd37ab73c0a", "proposed-texts/company-light.png"],
  ["dac1ceeed954766b54ae755d4854a89354674b7faaa115853e460f37a6767547", "proposed-texts/company-phone-dark.png"],
  ["a5209e4985581ffae3e2e8345343677de33d085be419cff8db54d15155708470", "proposed-texts/computer-light.png"],
  ["a346c672c2a2478736b847e829ca000b00f0c83948df3caccd1516a7b1cfbf07", "proposed-texts/end-light.png"],
  ["b92ecc4765d0de5e3886bbcf8f059d8019f666a8cac45b46d92855b157eb0580", "proposed-texts/inicio-computer-light.png"],
  ["f0f1dd09a3db5fba0e1f4922c2dbfa7c7ae3bd4d583a68fb58f38b6f8bf94bdc", "proposed-texts/inicio-phone-dark.png"],
  ["55b1609e05b78e81c28ccfbe502187c6d54b9fc728a528cf4efb84b73166f586", "proposed-texts/phone-dark.png"],
  ["34890487f984724c439971f0e4f3235e7457256e2774d80ae51345b457d7301d", "proposed-texts/phone-light.png"],
  ["661aeb479948ad8cf22af4d114d06975b90ba701ca9f40f567a1f4edf802b49f", "proposed-texts/small-correct-dark.png"],
  ["75e4e504bef6b50de3ea4b51d3c7997054a5f8ab0e1b333863220933240c49cd", "proposed-texts/typed-on-light.png"],
  ["84ab3d3121142e8b622e25b0fe12281d79fac8310d3c8e38b2d1c89f8675e6f3", "proposed-texts/wide-dark.png"],
  // Personas and Puestos of Administración, looked at on 2027-01-01.
  ["6e4d14ce9ebbc6c555e751229aa89eac5a01ba330b3b000a47a311e0bf3ca7c3", "admin-people/handover-1440-dark.png"],
  ["b17ea7fbb16518103085618aed8354077521f96551a310388f4b78aa65656d91", "admin-people/history-1440-dark.png"],
  ["e7644caac36edf74ffdc79c9a68adffd8ac50339a7987dfbe1b6439fcf1afd6b", "admin-people/role-1440-light.png"],
  // A page of an agent that asked for too many files, looked at on 2027-01-01.
  ["8ea5099d62c37776f757d31db8ba47164a2611555c9aa7d6bf2779df26f62999", "private-pages/limit-computer-dark.png"],
  ["fa3447eda2657b19f39e38479e40278dcea4b5bf7a8caaed51de37b19bcbc351", "private-pages/limit-computer-light.png"],
  ["1d206405e0859b4b9dc68b881d1df0e694b340ff3e349f628127c478d156439e", "private-pages/limit-phone-dark.png"],
  ["562448ae77c1fb77c54217410732e89b3676a30faeafc2072c6fdd0ba8cd79f8", "private-pages/limit-phone-light.png"],
  // The list of the day and the stickers that a page of an agent prints, looked at on 2027-01-01.
  ["d31b6310581a117a58f655d770c2c27ca225688a1469f5b95f8ab199e0366c7c", "private-pages/stickers-1.png"],
  ["9a07c3d5084b3d4b7771500207b380b5d39191c24733da10a86a679b7e524247", "private-pages/stickers-2.png"],
  ["0531b2303e6ef4b3474aed0509bb5b28ab64f93857326de1b92d60675a7216a5", "private-pages/stickers-3.png"],
  ["56403a6e221775818e0f27ded124824986dd351a835d9a2d815fd9d09c4b2e7b", "private-pages/today-computer-dark.png"],
  ["038236ef64c1939b883e24bd6f9e5844cb71042e3383ab33909f0574b7afbe56", "private-pages/today-computer-light.png"],
  ["81cd0cbdb5c7db0e85f60e841d2fe9dc2a36b16f27e7999708eb68f43a4a147b", "private-pages/today-paper.png"],
  ["749ee8f701f069b553a5725b3cb3746c1a13caeb055f120fcfbd045767e34cd6", "private-pages/today-phone-dark.png"],
  ["e2d35daed75264cd94e4d1aeacee1a1e39880d18e61e24fd255465500ac038f6", "private-pages/today-phone-light.png"],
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
  if (bytes.includes(0) || /\.(?:png|webp|jpe?g|gif|ico|avif|mp4|webm|mov|woff2?|ttf|otf)$/i.test(file)) {
    if (!reviewed.has(createHash("sha256").update(bytes).digest("hex"))) found.add("unreviewed media or font");
  } else {
    const text = bytes.toString();
    if (mark.test(text)) found.add("retired symbol");
    if (/rubik/i.test(text)) found.add("Rubik");
    // The bare start of an address, to which the code adds a picture or a font it has in a variable, embeds none. The file of that font is looked at as any other.
    if (/data:(?:image|video|font)\/(?!(?:png|woff2);base64,(?:"\s*\+\s*[a-z_$]|\$\{))/i.test(text)) found.add("unreviewed inline media");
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
