// После сборки: создаёт dist/sw.js со списком файлов для офлайн-кэша.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full) : [full];
  });
}

const files = walk(dist)
  .map(f => path.relative(dist, f).split(path.sep).join("/"))
  .filter(f => f !== "sw.js" && !f.endsWith(".map"));

const hash = crypto.createHash("sha1");
files.sort().forEach(f => hash.update(f).update(fs.readFileSync(path.join(dist, f))));
const version = hash.digest("hex").slice(0, 10);

const list = ["./", ...files.map(f => "./" + f)];
const tpl = fs.readFileSync(path.join(root, "scripts", "sw.template.js"), "utf8");
fs.writeFileSync(
  path.join(dist, "sw.js"),
  tpl.replace("__VERSION__", version).replace("__PRECACHE__", JSON.stringify(list, null, 2))
);
console.log(`sw.js: ${list.length} файлов, версия ${version}`);
