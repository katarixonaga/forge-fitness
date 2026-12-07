// Small RFC-4180-ish CSV parser: quoted fields, "" escapes, CRLF / LF / CR, BOM strip,
// delimiter auto-detection (, ; tab) from the header line.

/** Pick the delimiter that occurs most often (outside quotes) in one line. Ties prefer ','. */
export function detectDelimiter(line) {
  const counts = { ',': 0, ';': 0, '\t': 0 };
  let inQ = false;
  for (const c of line) {
    if (c === '"') inQ = !inQ;
    else if (!inQ && c in counts) counts[c]++;
  }
  let best = ',';
  for (const d of [';', '\t']) if (counts[d] > counts[best]) best = d;
  return best;
}

/**
 * Parse CSV text into an array of string arrays. Blank lines are dropped.
 * @param {string} text
 * @param {{delimiter?: string}} [opts]
 * @returns {string[][]}
 */
export function parseCsv(text, { delimiter } = {}) {
  text = String(text ?? '');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  if (!delimiter) {
    const firstLine = text.slice(0, text.search(/\r|\n|$/));
    delimiter = detectDelimiter(firstLine);
  }
  const dc = delimiter.charCodeAt(0);
  const n = text.length;
  const rows = [];
  let row = [];
  let i = 0;

  while (i < n) {
    let field;
    if (text.charCodeAt(i) === 34) {
      // Quoted field: jump between quote characters with indexOf (fast on big files).
      let j = i + 1;
      field = '';
      for (;;) {
        const q = text.indexOf('"', j);
        if (q < 0) { field += text.slice(j); i = n; break; } // unterminated quote: take the rest
        field += text.slice(j, q);
        if (text.charCodeAt(q + 1) === 34) { field += '"'; j = q + 2; continue; }
        i = q + 1;
        break;
      }
      // Lenient: keep stray characters between the closing quote and the delimiter.
      while (i < n) {
        const c = text.charCodeAt(i);
        if (c === dc || c === 10 || c === 13) break;
        field += text[i++];
      }
    } else {
      let j = i;
      while (j < n) {
        const c = text.charCodeAt(j);
        if (c === dc || c === 10 || c === 13) break;
        j++;
      }
      field = text.slice(i, j);
      i = j;
    }
    row.push(field);

    if (i >= n) break;
    const c = text.charCodeAt(i);
    if (c === dc) {
      i++;
      if (i >= n) row.push(''); // trailing delimiter at end of file
      continue;
    }
    // Line break (CRLF, LF or lone CR).
    i += c === 13 && text.charCodeAt(i + 1) === 10 ? 2 : 1;
    rows.push(row);
    row = [];
  }
  if (row.length) rows.push(row);
  return rows.filter(r => !(r.length === 1 && r[0].trim() === ''));
}
