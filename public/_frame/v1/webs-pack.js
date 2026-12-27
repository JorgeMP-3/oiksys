// OikSys frame v1 · a folder of the person's computer as the tar.gz that Webs takes, made in the browser: whoever has
// built a website does not need to know how to pack it. The server opens it and checks it again (src/webs-archive.mjs).
export const MAX_UPLOAD = 25 * 1024 * 1024, MAX_EXPANDED = 100 * 1024 * 1024, MAX_FILES = 10_000;
// The files of a website that Webs serves: the keys of WEB_MIME.
export const WEB_FILES = /\.(?:html|css|m?js|json|txt|xml|svg|ico|png|jpe?g|gif|webp|avif|woff2?|ttf|otf|mp4|webm|mp3|ogg|vtt|pdf|wasm)$/i;
const encoder = new TextEncoder(), fail = (kind, name) => { throw Object.assign(new Error(kind), { kind, name }); };

/** The files that go, with their path inside the website, and how many of the folder are left out: also the hidden ones and those that a Mac adds. */
export function siteFiles(files) {
  const all = [...files].map((file) => ({ file, path: file.webkitRelativePath ? file.webkitRelativePath.split("/").slice(1).join("/") : file.name }));
  const kept = all.filter(({ path }) => WEB_FILES.test(path) && !path.split("/").some((part) => part.startsWith(".") || part === "__MACOSX"));
  return { files: kept, left: all.length - kept.length };
}
/** A path that fits in the header of a tar: 100 bytes, or 155 before a bar and 100 after it. */
function nameOf(path) {
  const size = (text) => encoder.encode(text).length;
  if (/[\\\u0000-\u0020\u007f%?#:]/.test(path)) fail("names", path);
  if (size(path) <= 100) return [path, ""];
  for (let at = path.indexOf("/"); at > 0; at = path.indexOf("/", at + 1)) if (size(path.slice(at + 1)) <= 100 && size(path.slice(0, at)) <= 155) return [path.slice(at + 1), path.slice(0, at)];
  return fail("names", path);
}
function header(path, size) {
  const block = new Uint8Array(512), [name, prefix] = nameOf(path), write = (text, at) => block.set(encoder.encode(text), at), octal = (n, at, width) => write(n.toString(8).padStart(width - 1, "0") + "\0", at);
  write(name, 0); octal(0o644, 100, 8); octal(0, 108, 8); octal(0, 116, 8); octal(size, 124, 12); octal(0, 136, 12); write("        0", 148); write("ustar\u000000", 257); write(prefix, 345);
  write(block.reduce((sum, byte) => sum + byte, 0).toString(8).padStart(6, "0") + "\0 ", 148);
  return block;
}
/** @param {FileList | File[]} chosen  @returns {Promise<{ body: Blob, files: number | null, left: number }>}  rejects with { kind } */
export async function packSite(chosen) {
  const [first] = chosen;
  if (chosen.length === 1 && /\.(?:tar\.gz|tgz)$/i.test(first.name)) return first.size > MAX_UPLOAD ? fail("big") : { body: first, files: null, left: 0 };
  if (chosen.length === 1 && /\.zip$/i.test(first.name)) fail("zip");
  const { files, left } = siteFiles(chosen);
  if (!files.length) fail("kind");
  if (!files.some(({ path }) => path === "index.html")) fail("index");
  if (files.length > MAX_FILES || files.reduce((sum, { file }) => sum + 512 + 512 * Math.ceil(file.size / 512), 1024) > MAX_EXPANDED) fail("big");
  if (typeof CompressionStream === "undefined") fail("pack");
  const tar = new Blob([...files.flatMap(({ file, path }) => [header(path, file.size), file, new Uint8Array((512 - (file.size % 512)) % 512)]), new Uint8Array(1024)]);
  const body = await new Response(tar.stream().pipeThrough(new CompressionStream("gzip"))).blob();
  return body.size > MAX_UPLOAD ? fail("big") : { body, files: files.length, left };
}
