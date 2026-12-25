/** The last JSON object in a reply (after the searching, the answer comes last; a ```json fence or bare). */
export function lastJson(text: string): unknown {
  const starts: number[] = [];
  const found: [number, number][] = [];
  let inStr = false, esc = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"' && starts.length) inStr = true;
    else if (c === "{") starts.push(i);
    else if (c === "}" && starts.length) { const s = starts.pop()!; if (!starts.length) found.push([s, i + 1]); }
  }
  for (let k = found.length - 1; k >= 0; k--) {
    try { return JSON.parse(text.slice(found[k][0], found[k][1])); } catch { /* not JSON: try the one before */ }
  }
  return undefined;
}
