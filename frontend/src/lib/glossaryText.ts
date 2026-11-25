/** Para buscar sin que importen mayúsculas ni tildes («hándicap» = «handicap»). */
export const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

export const stripTags = (s: string) => s.replace(/<[^>]+>/g, "");

/** Un trozo de un texto del glosario: en superíndice (`<sup>`) o no, y si coincide con lo buscado. */
export interface TextPart {
  text: string;
  sup: boolean;
  hit: boolean;
}

/** Un texto del glosario en trozos: lo que va en `<sup>…</sup>` aparte y, si
 * se busca algo, lo que coincide marcado (sin mayúsculas ni tildes, como la
 * búsqueda: «handicap» marca «Hándicap»). */
export function textParts(text: string, query: string): TextPart[] {
  const raw: { text: string; sup: boolean }[] = [];
  const re = /<sup>(.*?)<\/sup>/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) raw.push({ text: text.slice(last, m.index), sup: false });
    raw.push({ text: m[1], sup: true });
    last = re.lastIndex;
  }
  if (last < text.length) raw.push({ text: text.slice(last), sup: false });

  const q = fold(query.trim());
  if (!q) return raw.map((p) => ({ ...p, hit: false }));
  const out: TextPart[] = [];
  for (const p of raw) {
    // Cada letra del texto plegado sabe de qué trozo del original sale.
    let folded = "";
    const start: number[] = [];
    const end: number[] = [];
    let pos = 0;
    for (const ch of p.text) {
      const f = fold(ch);
      for (let k = 0; k < f.length; k++) {
        start.push(pos);
        end.push(pos + ch.length);
      }
      folded += f;
      pos += ch.length;
    }
    let from = 0;
    for (let j = folded.indexOf(q); j >= 0; j = folded.indexOf(q, j + q.length)) {
      const a = start[j];
      const b = end[j + q.length - 1];
      if (a > from) out.push({ text: p.text.slice(from, a), sup: p.sup, hit: false });
      out.push({ text: p.text.slice(a, b), sup: p.sup, hit: true });
      from = b;
    }
    if (from < p.text.length) out.push({ text: p.text.slice(from), sup: p.sup, hit: false });
  }
  return out;
}
