import SftpClient from "ssh2-sftp-client";
import { readFileSync, writeFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "../..");
const catalog = JSON.parse(
  readFileSync(join(root, "wordpress-plugins/.deploy/wpengine-sftp-catalog.json"), "utf8"),
);
const row = catalog.rows.find((r) => r.site === "neodigital.ca");
if (!row) throw new Error("no neodigital row");

const nextBlock = `# BEGIN NEO Pulse SPA
<IfModule mod_rewrite.c>
RewriteEngine On

# Static assets stay on disk.
RewriteRule ^app/assets/ - [L]
RewriteRule ^neo-pulse/assets/ - [L]
RewriteRule ^mobile/assets/ - [L]
RewriteRule ^app/(branding|marketing)/ - [L]
RewriteRule ^neo-pulse/(branding|marketing)/ - [L]
RewriteRule ^mobile/(branding|marketing)/ - [L]
RewriteRule ^app/(favicon\\.svg|build-info\\.json|robots\\.txt|placeholder\\.svg|mobile-manifest\\.webmanifest|bulk-auto-generate-template\\.csv|mobile\\.html)$ - [L]
RewriteRule ^neo-pulse/(favicon\\.svg|build-info\\.json|robots\\.txt|placeholder\\.svg|bulk-auto-generate-template\\.csv)$ - [L]
RewriteRule ^mobile/(favicon\\.svg|build-info\\.json|robots\\.txt|placeholder\\.svg|mobile-manifest\\.webmanifest)$ - [L]

# HTML/SPA routes go through WordPress so nd-pulse-wp-gate can require WP login.
# Reporting paths under these prefixes stay public in the mu-plugin.
RewriteRule ^app(/.*)?$ /index.php [L]
RewriteRule ^neo-pulse(/.*)?$ /index.php [L]
RewriteRule ^mobile(/.*)?$ /index.php [L]
</IfModule>
# END NEO Pulse SPA`;

const sftp = new SftpClient();
await sftp.connect({
  host: row.host,
  port: row.port || 2222,
  username: row.username,
  password: row.password,
});

const localGate = join(__dirname, "mu-plugins/nd-pulse-wp-gate.php");
const remoteGate = "/wp-content/mu-plugins/nd-pulse-wp-gate.php";
await sftp.put(localGate, remoteGate);
const gateStat = await sftp.stat(remoteGate);
console.log("uploaded gate bytes", gateStat.size);

let ht = (await sftp.get("/.htaccess")).toString("utf8");
const begin = "# BEGIN NEO Pulse SPA";
const end = "# END NEO Pulse SPA";
const i = ht.indexOf(begin);
const j = ht.indexOf(end);
if (i < 0 || j < 0) throw new Error("SPA block missing in .htaccess");
const updated = ht.slice(0, i) + nextBlock + ht.slice(j + end.length);
const tmp = join(__dirname, ".htaccess.neodigital-gate");
writeFileSync(tmp, updated, "utf8");
await sftp.put(tmp, "/.htaccess");
console.log("updated root .htaccess SPA gate block");

const subHt = join(__dirname, "spa-subdir.htaccess");
const indexRedirect = join(__dirname, "spa-index-redirect.html");
for (const dir of ["app", "neo-pulse", "mobile"]) {
  const remote = `/${dir}/.htaccess`;
  await sftp.put(subHt, remote);
  console.log("updated", remote);
  const remoteIndex = `/${dir}/index.html`;
  // Keep a backup once, then force entry through WP gate.
  const bak = `/${dir}/index.html.pre-wp-gate`;
  if (!(await sftp.exists(bak)) && (await sftp.exists(remoteIndex))) {
    await sftp.rename(remoteIndex, bak);
    console.log("backed up", remoteIndex);
  }
  await sftp.put(indexRedirect, remoteIndex);
  console.log("replaced", remoteIndex);
}

await sftp.end();
console.log("done");
