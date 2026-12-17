/**
 * Lenient delimited-text parser for National Bridge Inventory files, which
 * use either double or single quotes as text qualifiers.
 */

export interface CsvOptions {
  delimiter?: string;
  /** Quote character; detected from the data when omitted. */
  quote?: '"' | "'";
}

/** Guess the text qualifier from the first lines of a file. */
export function detectQuote(text: string, delimiter = ','): '"' | "'" {
  const sample = text.slice(0, 20000).split(/\r?\n/).slice(1, 50).join('\n');
  const count = (q: string) =>
    (sample.match(new RegExp(`(^|${escape(delimiter)})${escape(q)}`, 'gm')) ?? []).length;
  return count("'") > count('"') ? "'" : '"';
}

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Split delimited text into rows of fields. A quote only opens a field at its
 * start and only closes it before a delimiter or line end, so stray
 * apostrophes inside names survive.
 */
export function parseDelimitedRows(text: string, options: CsvOptions = {}): string[][] {
  const delimiter = options.delimiter ?? ',';
  const quote = options.quote ?? detectQuote(text, delimiter);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let fieldStart = true;
  const n = text.length;
  for (let i = 0; i < n; i++) {
    const ch = text[i] as string;
    if (inQuotes) {
      if (ch === quote) {
        const next = text[i + 1];
        if (next === quote) {
          field += quote;
          i++;
        } else if (next === undefined || next === delimiter || next === '\n' || next === '\r') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (fieldStart && ch === quote) {
      inQuotes = true;
      fieldStart = false;
      continue;
    }
    if (ch === delimiter) {
      row.push(field);
      field = '';
      fieldStart = true;
      continue;
    }
    if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
      field = '';
      fieldStart = true;
      continue;
    }
    field += ch;
    fieldStart = false;
  }
  if (field !== '' || row.length) {
    row.push(field);
    if (row.length > 1 || row[0] !== '') rows.push(row);
  }
  return rows;
}

/** Parse delimited text with a header row into records keyed by column name. */
export function parseDelimited(text: string, options: CsvOptions = {}): Record<string, string>[] {
  const rows = parseDelimitedRows(text.replace(/^\uFEFF/, ''), options);
  const header = (rows.shift() ?? []).map((h) => h.trim().replace(/^['"]|['"]$/g, ''));
  return rows.map((r) => {
    const rec: Record<string, string> = {};
    header.forEach((h, i) => {
      rec[h] = (r[i] ?? '').trim();
    });
    return rec;
  });
}
