import { openSync, type Font } from "fontkit";
import path from "node:path";
import QRCode from "qrcode";
import sharp from "sharp";
import { ist } from "./core";
import type { Data } from "./db";

export function passDetails(event: Data, student: Data) {
  return {
    title: event.title || student.title,
    starts: event.starts,
    venue: event.venue,
    name: student.name,
    roll: student.roll,
  };
}
export type PassDetails = ReturnType<typeof passDetails>;

const yellow = "#fff342";
const ink = "#101110";
const paper = "#ffffff";
const grey = "#bfc2bc";
const width = 960;

// Convert bundled glyph outlines to paths. The server may have no system fonts.
// Only numeric glyph geometry enters the SVG, never the attendee's raw text.
const cache = new Map<boolean, Font>();
function ticketFont(bold: boolean) {
  const entry = cache.get(bold);
  if (entry) return entry;
  const root = path.join(process.cwd(), "node_modules", "@fontsource");
  const latin = openSync(
    path.join(
      root,
      "space-grotesk/files",
      bold ? "space-grotesk-latin-700-normal.woff" : "space-grotesk-latin-500-normal.woff",
    ),
  );
  if (!("layout" in latin)) throw Error("Invalid ticket font");
  cache.set(bold, latin);
  return latin;
}

function shape(word: string, font: Font, size: number, max: number) {
  let advance = 0;
  let paths = "";
  const scale = size / font.unitsPerEm;
  const { glyphs, positions } = font.layout(word);
  for (const [i, glyph] of glyphs.entries()) {
    const pos = positions[i];
    const outline = glyph.path.toSVG();
    if (outline)
      paths += `<path transform="translate(${advance + pos.xOffset * scale} ${-pos.yOffset * scale}) scale(${scale} ${-scale})" d="${outline}"/>`;
    advance += pos.xAdvance * scale;
  }
  return { paths, width: Math.min(advance, max), fit: advance > max ? max / advance : 1 };
}

export async function renderEntryPass(proof: string, pass: PassDetails) {
  const layers: { input: Buffer; left: number; top: number }[] = [];
  let lettering = "";
  function label(
    value: string,
    x: number,
    y: number,
    size: number,
    color: string,
    max: number,
    align: "left" | "center" | "right" = "left",
    bold = true,
  ) {
    const font = ticketFont(bold);
    const text =
      (value || "")
        .normalize()
        .replace(/\p{Cc}/gu, " ")
        .trim() || "—";
    const space = (font.glyphForCodePoint(32).advanceWidth * size) / font.unitsPerEm;
    let line: ReturnType<typeof shape>[] = [];
    let lineWidth = 0;
    let top = y;
    function flush() {
      let pen = align === "right" ? x - lineWidth : align === "center" ? x - lineWidth / 2 : x;
      for (const word of line) {
        lettering += `<g fill="${color}" transform="translate(${pen} ${top + size * 0.8}) scale(${word.fit} 1)">${word.paths}</g>`;
        pen += word.width + space;
      }
      line = [];
      lineWidth = 0;
      top += Math.ceil(size * 1.32);
    }
    for (const part of text.split(/\s+/u)) {
      const word = shape(part, font, size, max);
      if (line.length && lineWidth + space + word.width > max) flush();
      if (line.length) lineWidth += space;
      line.push(word);
      lineWidth += word.width;
    }
    flush();
    return top - Math.floor(size * 0.3);
  }
  const logo = await sharp(path.join(process.cwd(), "public", "knit.webp"))
    .resize(88, 88)
    .composite([
      {
        input: Buffer.from('<svg width="88" height="88"><circle cx="44" cy="44" r="44"/></svg>'),
        blend: "dest-in",
      },
    ])
    .png()
    .toBuffer();
  layers.push({ input: logo, left: 50, top: 28 });
  label("E-Cell KNIT", 162, 56, 42, paper, 400);
  label("ENTRY PASS", 904, 59, 32, yellow, 295, "right");
  const titleEnd = label(pass.title, 56, 197, 76, ink, 848);
  const dateY = titleEnd + 48;
  const venueY = label(ist(pass.starts), 114, dateY, 36, ink, 782) + 30;
  const split = label(pass.venue, 114, venueY, 36, ink, 782, "left", false) + 62;
  label("ATTENDEE", 56, split + 46, 25, yellow, 510);
  label("ROLL NO.", 904, split + 46, 25, yellow, 284, "right");
  const nameEnd = label(pass.name, 56, split + 94, 44, paper, 548);
  const rollEnd = label(pass.roll, 904, split + 94, 44, paper, 268, "right");
  const top = Math.max(nameEnd, rollEnd) + 50;
  // Keep every functional module square and leave a full quiet zone.
  const { modules } = QRCode.create(proof, { errorCorrectionLevel: "M" });
  const n = modules.size;
  const unit = Math.floor(740 / (n + 10));
  const side = unit * (n + 10);
  const left = Math.floor((width - side) / 2);
  let dots = "";
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!modules.get(r, c)) continue;
      const radius = modules.isReserved(r, c) ? 0 : unit * 0.36;
      dots +=
        '<rect x="' +
        (left + (c + 5) * unit) +
        '" y="' +
        (top + (r + 5) * unit) +
        '" width="' +
        unit +
        '" height="' +
        unit +
        '" rx="' +
        radius +
        '"/>';
    }
  }
  const base = top + side;
  label("Show this code at check-in", 480, base + 34, 32, paper, 856, "center", false);
  label("TICKET ID", 480, base + 119, 24, yellow, 240, "center");
  const end = label(proof.split(".")[0], 480, base + 162, 29, grey, 848, "center", false);
  const height = end + 48;
  const background = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="${height}">
    <rect width="960" height="${height}" fill="${ink}" rx="38"/>
    <circle cx="94" cy="72" r="45" stroke="${yellow}" stroke-width="3"/>
    <path d="M633 57l-14 30m31-30-14 30m31-30-14 30" fill="none" stroke="${yellow}" stroke-width="7"/>
    <path fill="${yellow}" d="M0 144H960V${split}H0Z"/>
    <g fill="none" stroke="${ink}" stroke-width="3.5" stroke-linecap="round">
      <g transform="translate(56 ${dateY - 4})">
        <rect x="2" y="6" width="34" height="31" rx="5"/><path d="M3 16H35M11 2V10M27 2V10"/>
      </g>
      <g transform="translate(56 ${venueY - 4})">
        <path d="M19 39S4 25 4 16a15 15 0 1 1 30 0Q34 25 19 39Z"/><circle cx="19" cy="16" r="5"/>
      </g>
    </g>
    <path stroke="${ink}" stroke-width="10" stroke-dasharray="14 12" d="M0 ${split}H960"/>
    <rect fill="white" x="${left}" y="${top}" width="${side}" height="${side}" rx="32"/>
    <g fill="#000">${dots}</g>
    ${lettering}
    <path stroke="#383937" stroke-width="2" d="M56 ${base + 90}H904"/>
  </svg>`;
  return sharp(Buffer.from(background)).composite(layers).png().toBuffer();
}
