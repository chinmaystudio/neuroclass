// Coarse screen for a teacher. Never affects scores, warnings or identity.
// Compare only the same task and language. Exclude supplied starter windows.
const WORDS = new Set('def class function if elif else return break continue while for in of import from try except catch finally switch case default do public protected private static let const var void int char float double long string bool boolean true false True False null None print input range len main new this self include using namespace std cin cout'.split(' '));

export function windowsFor(source: string, language: string) {
  const rows = new Map<string, number>();
  const tokens: string[] = [];
  const lines: number[] = [];
  const code = source.slice(0,32000).replace(/\/\*[\s\S]*?\*\//g, s => s.replace(/[^\n]/g, ' '));
  for (const [lineNumber, line] of code.split('\n').entries()) {
    const body = line.split(language === 'python' ? '#' : '//')[0];
    const atoms = body.match(/[A-Za-z_$]\w*|\d+(?:\.\d+)?|==|!=|>=|<=|&&|\|\||[^\s]/g) ?? [];
    for (const atom of atoms) {
      tokens.push(/^[A-Za-z_$]/.test(atom) && !WORDS.has(atom) ? 'ID' : atom);
      lines.push(lineNumber + 1);
      if (tokens.length >= 12) {
        rows.set(tokens.slice(-12).join(' '), lines[tokens.length-12]);
        if (rows.size >= 1200) return rows;
      }
    }
  }
  return rows;
}

export function compareWindows(a: Map<string, number>, b: Map<string, number>) {
  if (Math.min(a.size,b.size)<20) return null;
  let shared = 0;
  const matches: Array<[number,number]> = [];
  for (const [pattern,line] of a) {
    const other = b.get(pattern);
    if (!other) continue;
    shared++;
    if (matches.length<4 && !matches.some(([left])=>Math.abs(left-line)<3)) matches.push([line,other]);
  }
  const score = Math.round(100 * shared / (a.size+b.size-shared));
  return shared >= 18 && score >= 65 ? { score, matches } : null;
}
