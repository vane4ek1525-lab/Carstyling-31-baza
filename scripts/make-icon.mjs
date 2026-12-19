import fs from "node:fs";
import path from "node:path";
import pngToIco from "png-to-ico";

const source = path.resolve("public/icons/icon-512.png");
const targetDir = path.resolve("build");
const target = path.join(targetDir, "icon.ico");

if (!fs.existsSync(source)) {
  throw new Error(`Не найден файл иконки: ${source}`);
}

fs.mkdirSync(targetDir, { recursive: true });
const ico = await pngToIco(source);
fs.writeFileSync(target, ico);
console.log(`Windows icon created: ${target}`);
