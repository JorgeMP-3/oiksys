// Settings that changed name. They began with NEXO_, the first name of the product; now they begin with OIKSYS_.
// This version still reads the old names and says in the log which ones it found. The next one does not: then this
// file goes, and whoever calls it reads the environment as it is.
export const RENAMED = ["DIST_DIR", "FORMAT_APPROVALS_ENABLED", "HOST", "OAUTH_CLIENT_ID", "OAUTH_CLIENT_SECRET_FILE",
  "OAUTH_INTERNAL_ORIGIN", "OAUTH_ISSUER", "OAUTH_PUBLIC_ORIGIN", "OAUTH_RESOURCE", "OAUTH_SCOPE",
  "OIDC_CLIENT_SECRET_FILE", "OIDC_ENTRADA", "OIDC_INTERNAL_ORIGIN", "OIDC_ISSUER", "OWNER_IDS_FILE", "PG_DATABASE",
  "PG_HOST", "PG_PASSWORD_FILE", "PG_PORT", "PG_USER", "PLUGINS_FILE", "PORT", "PUBLIC_ORIGIN", "SLOT",
  "TOKEN_KEY_FILE", "VERSION", "WEBS_DIR", "WORKSPACE"];

const reported = new WeakSet();

// The same settings, all under their new name. If both names are set, the new one counts. The log gets names, never
// values, and once for each environment, however many parts of the program read it.
export function currentSettings(env = process.env, report = console.warn) {
  const old = RENAMED.filter(name => env[`NEXO_${name}`] !== undefined);
  if (!old.length) return env;
  const settings = { ...env }, used = [], ignored = [];
  for (const name of old) {
    delete settings[`NEXO_${name}`];
    if (env[`OIKSYS_${name}`] === undefined) {
      settings[`OIKSYS_${name}`] = env[`NEXO_${name}`];
      used.push(`NEXO_${name}`);
    } else ignored.push(`NEXO_${name}`);
  }
  if (!reported.has(env)) {
    reported.add(env);
    const parts = [];
    if (used.length) parts.push(`rename ${used.join(", ")}: this version is the last one that reads them`);
    if (ignored.length) parts.push(`remove ${ignored.join(", ")}: ignored, because the new name is set too`);
    report(`Settings called NEXO_… are now called OIKSYS_…: ${parts.join("; ")}`);
  }
  return settings;
}
