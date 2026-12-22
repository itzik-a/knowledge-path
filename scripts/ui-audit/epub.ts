/* A small made-up EPUB for the UI audit (PLAN.md §45): built in the browser with fflate, its cover drawn on a
   canvas. English, three chapters long enough for several pages, a contents page (nav.xhtml), a footnote link
   and a picture; `hebrew` makes a short right-to-left one. None of it is from a real book. */
import { strToU8, unzipSync, zipSync } from "fflate";

const P = [
  "The path leaves the village between two stone walls and climbs toward the ridge, where the wind comes from three directions at once and the sheep stand with their backs to it.",
  "Walking slowly is a skill. At first the mind runs ahead of the feet, already at the summit, already home; after an hour it settles into the rhythm of breath and step, and the hill becomes a series of small decisions.",
  "Nobody remembers who built the walls. They follow no property line that the land registry knows of, and in places they run straight up slopes no farmer would have wanted, as if someone had simply enjoyed lifting stones.",
  "The old guidebook calls this stretch tedious. It is not tedious; it is quiet, which is different. Quiet asks something of the walker that a view does not.",
  "Near the cairn the grass gives way to moss, and the moss to bare granite polished by ice that left ten thousand years ago. Lichen grows on it at the speed of a few millimetres a century.",
  "A walk is also a conversation with the people who walked before. Their footprints are gone, but their choices remain in the line of the path: here they avoided a bog, there they went the long way round a boulder for reasons no one can now explain.",
];

const chapter = (title: string, n: number, extra = "") => `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>${title}</title><link rel="stylesheet" href="../style.css"/></head>
<body><section><h1 id="c${n}">${title}</h1>
${Array.from({ length: 6 }, (_, i) => P.map((p, j) => `<p${i === 0 && j === 0 ? ' class="first"' : ""}>${p}${i === 1 && j === 2 ? `<a epub:type="noteref" href="notes.xhtml#n${n}"><sup>${n}</sup></a>` : ""}</p>`).join("\n")).join("\n")}
${extra}</section></body></html>`;

const HE = [
  "השביל יוצא מהכפר בין שתי חומות אבן ומטפס אל הרכס, שם הרוח נושבת משלושה כיוונים בבת אחת.",
  "הליכה איטית היא מיומנות. בהתחלה המחשבה רצה לפני הרגליים, וכעבור שעה היא מתיישבת בקצב של נשימה וצעד.",
  "איש אינו זוכר מי בנה את החומות. הן אינן הולכות לפי שום גבול שהרישום מכיר.",
];

async function coverPng(title: string, hebrew: boolean): Promise<Uint8Array> {
  const c = document.createElement("canvas");
  c.width = 600; c.height = 900;
  const g = c.getContext("2d")!;
  g.fillStyle = hebrew ? "#2F4858" : "#33658A"; g.fillRect(0, 0, 600, 900);
  g.fillStyle = "#F6AE2D"; g.beginPath(); g.arc(300, 380, 120, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#F4F1DE"; g.font = "bold 46px serif"; g.textAlign = "center";
  g.fillText(title, 300, 680);
  g.font = "28px serif"; g.fillText(hebrew ? "נוי שקד" : "Ada Rowan", 300, 740);
  const blob = await new Promise<Blob>((res) => c.toBlob((b) => res(b!), "image/png"));
  return new Uint8Array(await blob.arrayBuffer());
}

export async function auditEpub(hebrew = false): Promise<File> {
  const title = hebrew ? "ספר ההליכות הקטן" : "A Small Book of Walks";
  const lang = hebrew ? "he" : "en";
  const chapters = hebrew
    ? [["על הרכס", `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><body><h1>על הרכס</h1>${Array.from({ length: 8 }, () => HE.map((p) => `<p>${p}</p>`).join("")).join("")}</body></html>`]]
    : [
      ["The Ridge", chapter("The Ridge", 1, `<p><img src="../Images/cover.png" alt="The ridge at dusk"/></p>`)],
      ["Walls", chapter("Walls", 2)],
      ["Going Slowly", chapter("Going Slowly", 3)],
    ];
  const files: Record<string, Uint8Array> = {
    mimetype: strToU8("application/epub+zip"),
    "META-INF/container.xml": strToU8(`<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`),
    "OEBPS/style.css": strToU8("p { color: red; font-family: Comic Sans MS; }"),
    "OEBPS/Images/cover.png": await coverPng(title, hebrew),
    "OEBPS/Text/notes.xhtml": strToU8(`<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Notes</h1><p id="n1">1. The walls are older than the village.</p><p id="n2">2. Some say a monastery.</p><p id="n3">3. Or no one at all.</p></body></html>`),
  };
  chapters.forEach(([, html], i) => { files[`OEBPS/Text/ch${i + 1}.xhtml`] = strToU8(html); });
  const items = chapters.map((_, i) => `<item id="ch${i + 1}" href="Text/ch${i + 1}.xhtml" media-type="application/xhtml+xml"/>`).join("");
  const refs = chapters.map((_, i) => `<itemref idref="ch${i + 1}"/>`).join("");
  files["OEBPS/nav.xhtml"] = strToU8(`<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol>${chapters.map(([t], i) => `<li><a href="Text/ch${i + 1}.xhtml">${t}</a></li>`).join("")}</ol></nav></body></html>`);
  files["OEBPS/content.opf"] = strToU8(`<?xml version="1.0" encoding="utf-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${title}</dc:title><dc:creator>${hebrew ? "נוי שקד" : "Ada Rowan"}</dc:creator><dc:language>${lang}</dc:language></metadata>
<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${items}<item id="notes" href="Text/notes.xhtml" media-type="application/xhtml+xml"/><item id="cover" href="Images/cover.png" media-type="image/png" properties="cover-image"/><item id="css" href="style.css" media-type="text/css"/></manifest>
<spine${hebrew ? ' page-progression-direction="rtl"' : ""}>${refs}<itemref idref="notes" linear="no"/></spine></package>`);
  const zip = zipSync(files);
  return new File([zip as Uint8Array<ArrayBuffer>], hebrew ? "sefer.epub" : "A Small Book of Walks.epub", { type: "application/epub+zip" });
}

/** The made-up EPUB as Apple Books keeps one, a folder, zipped the way WebKit zips a dropped folder
    (`A Small Book of Walks.epub.zip`, its files under `A Small Book of Walks.epub/`), PLAN.md §46. */
export async function auditEpubFolderZip(): Promise<File> {
  const real = unzipSync(new Uint8Array(await (await auditEpub()).arrayBuffer()));
  const dir = "A Small Book of Walks.epub/";
  const out: Record<string, Uint8Array> = { [`${dir}iTunesMetadata.plist`]: strToU8("<plist/>") };
  for (const [k, v] of Object.entries(real)) out[dir + k] = v;
  return new File([zipSync(out) as Uint8Array<ArrayBuffer>], "A Small Book of Walks.epub.zip", { type: "application/zip" });
}
