/* A made-up PDF of several pages for the UI audit (PLAN.md §69): a title page, then pages of text, its last page wider
   than the others. `rtl` marks it as read right to left. None of it is from a real book. */
const LINES = [
  "The path leaves the village between two stone walls and climbs toward the ridge,",
  "where the wind comes from three directions at once and the sheep stand with",
  "their backs to it. Walking slowly is a skill. At first the mind runs ahead of",
  "the feet, already at the summit, already home; after an hour it settles into",
  "the rhythm of breath and step, and the hill becomes a series of decisions.",
  "Nobody remembers who built the walls. They follow no property line that the",
  "land registry knows of, and in places they run straight up slopes no farmer",
  "would have wanted, as if someone had simply enjoyed lifting stones.",
];

export function auditPdf(rtl = false, pages = 8): File {
  const objs: string[] = [];
  const kids = Array.from({ length: pages }, (_, i) => `${4 + i * 2} 0 R`).join(" ");
  objs[1] = `<</Type/Catalog/Pages 2 0 R${rtl ? "/ViewerPreferences<</Direction/R2L>>" : ""}>>`;
  objs[2] = `<</Type/Pages/Kids[${kids}]/Count ${pages}>>`;
  objs[3] = "<</Type/Font/Subtype/Type1/BaseFont/Times-Roman>>";
  for (let i = 0; i < pages; i++) {
    const wide = i === pages - 1;
    const text = i === 0
      ? "0.2 0.4 0.55 rg 72 520 451 160 re f 1 1 1 rg BT /F1 34 Tf 96 610 Td (A Small Paper on Walks) Tj 0 -36 Td /F1 16 Tf (Ada Rowan) Tj ET"
      : `BT /F1 22 Tf 72 760 Td (${i}. On the ${["", "Ridge", "Walls", "Moss", "Cairn", "Bog", "Way Home", "Map"][i] ?? "Path"}) Tj /F1 12.5 Tf 0 -14 Td ${Array.from({ length: 32 }, (_, k) => `0 -18 Td (${LINES[(k + i) % LINES.length]}) Tj`).join(" ")} ET BT /F1 11 Tf 290 40 Td (${i + 1}) Tj ET`;
    objs[4 + i * 2] = `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${wide ? "842 595" : "595 842"}]/Contents ${5 + i * 2} 0 R/Resources<</Font<</F1 3 0 R>>>>>>`;
    objs[5 + i * 2] = `<</Length ${text.length}>>stream\n${text}\nendstream`;
  }
  let out = "%PDF-1.4\n";
  const at: number[] = [];
  objs.forEach((o, i) => { at[i] = out.length; out += `${i} 0 obj${o}endobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n${at.slice(1).map((a) => `${String(a).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size ${objs.length}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
  return new File([out], rtl ? "Right to left.pdf" : "A Small Paper on Walks.pdf", { type: "application/pdf" });
}
