// Цвет неоновой подсветки. color-mix() не работает в Chrome 109 (Windows 7),
// поэтому все производные оттенки считаются здесь и кладутся в CSS-переменные.
function parse(hex: string): [number, number, number] {
  const h = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : "#69f4ed";
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}
function mix(c: number[], p: number, base: number[]) {
  return c.map((v, i) => Math.round(v * p + base[i] * (1 - p))).join(",");
}

export function applyNeon(hex: string) {
  const c = parse(hex);
  const s = document.documentElement.style;
  s.setProperty("--neon-cyan", hex);
  s.setProperty("--neon-rgb", c.join(","));
  s.setProperty("--neon-l", c.map(v => Math.round((v * 65 + 255 * 10) / 75)).join(","));
  s.setProperty("--neon-m22", mix(c, 0.22, [0x20, 0x26, 0x2b]));
  s.setProperty("--neon-m14", mix(c, 0.14, [0x1e, 0x24, 0x29]));
}
