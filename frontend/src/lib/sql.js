const KEYWORDS = new Set(
  (
    'SELECT FROM WHERE GROUP BY ORDER HAVING LIMIT OFFSET JOIN LEFT RIGHT INNER OUTER FULL CROSS ON AS AND OR NOT IN IS NULL ' +
    'LIKE ILIKE BETWEEN CASE WHEN THEN ELSE END DISTINCT WITH ASC DESC INTERVAL TRUE FALSE EXISTS ANY ALL FILTER OVER PARTITION ' +
    'USING NULLS FIRST LAST UNION INTERSECT EXCEPT ROWS'
  ).split(' '),
);

const NEWLINE_BEFORE = new Set(['FROM', 'WHERE', 'HAVING', 'LIMIT', 'OFFSET', 'GROUP', 'ORDER', 'UNION', 'INTERSECT', 'EXCEPT']);
const JOIN_STARTERS = new Set(['LEFT', 'RIGHT', 'INNER', 'FULL', 'CROSS']);
const JOIN_MODIFIERS = new Set(['LEFT', 'RIGHT', 'INNER', 'FULL', 'CROSS', 'OUTER']);

const TOKEN_RE = /(--[^\n]*)|('(?:[^']|'')*')|("(?:[^"]|"")*")|(\d+(?:\.\d+)?)|([A-Za-z_][\w$]*)|(\s+)|([\s\S])/g;

export function tokenize(text) {
  const tokens = [];
  TOKEN_RE.lastIndex = 0;
  let m;
  while ((m = TOKEN_RE.exec(text)) !== null) {
    if (m[1]) tokens.push({ type: 'comment', text: m[1] });
    else if (m[2]) tokens.push({ type: 'string', text: m[2] });
    else if (m[3]) tokens.push({ type: 'ident', text: m[3] });
    else if (m[4]) tokens.push({ type: 'number', text: m[4] });
    else if (m[5]) tokens.push({ type: 'word', text: m[5] });
    else if (m[6]) tokens.push({ type: 'space', text: m[6] });
    else tokens.push({ type: 'punct', text: m[7] });
  }
  return tokens;
}

/** Re-flows one-line SQL (as returned by the guardrail) into readable, indented clauses. */
export function formatSql(sql) {
  const tokens = tokenize((sql ?? '').trim().replace(/;+\s*$/, ''));
  const stack = []; // { kind: 'sub' | 'fn', clause, selectDepth }
  let clause = 'start';
  let selectDepth = -1;
  let out = '';
  let space = false;
  let prevTok = null;
  let prevWord = '';
  let between = false;
  let justBroke = false;

  const subDepth = () => stack.filter((s) => s.kind === 'sub').length;
  const inFn = () => stack.some((s) => s.kind === 'fn');
  const newline = (extra = 0) => {
    out = `${out.replace(/[ ]+$/, '')}\n${'  '.repeat(subDepth() + extra)}`;
    space = false;
    justBroke = true;
  };

  for (const t of tokens) {
    if (t.type === 'space') {
      if (!justBroke) space = true;
      continue;
    }
    const up = t.text.toUpperCase();
    let broke = false;

    if (t.type === 'word' && up === 'SELECT' && out && !inFn()) {
      const afterOpenSub = prevTok?.text === '(' && stack[stack.length - 1]?.kind === 'sub';
      if (afterOpenSub || (prevTok?.text === ')' && stack.length === 0)) {
        newline();
        broke = true;
      }
    }

    if (t.type === 'word' && !inFn()) {
      if (NEWLINE_BEFORE.has(up) || JOIN_STARTERS.has(up) || (up === 'JOIN' && !JOIN_MODIFIERS.has(prevWord))) {
        if (out) newline();
        broke = true;
      } else if ((up === 'AND' || up === 'OR') && (clause === 'where' || clause === 'having')) {
        if (up === 'AND' && between) {
          between = false;
        } else {
          newline(1);
          broke = true;
        }
      }
      if (up === 'BETWEEN') between = true;
    }

    if (space && out && !broke) out += ' ';
    space = false;
    justBroke = false;
    out += t.text;

    if (t.type === 'word') {
      if (up === 'SELECT') {
        clause = 'select';
        selectDepth = stack.length;
        newline(1);
      } else if (up === 'FROM' && !inFn()) clause = 'from';
      else if (up === 'WHERE') clause = 'where';
      else if (up === 'HAVING') clause = 'having';
      else if (up === 'GROUP') clause = 'group';
      else if (up === 'ORDER' && !inFn()) clause = 'order';
      else if (up === 'ON') clause = 'on';
      else if (up === 'LIMIT') clause = 'limit';
      prevWord = up;
    } else if (t.text === '(') {
      const isFn = prevTok?.type === 'word' && (!KEYWORDS.has(prevTok.text.toUpperCase()) || prevTok.text.toUpperCase() === 'OVER');
      stack.push({ kind: isFn ? 'fn' : 'sub', clause, selectDepth });
    } else if (t.text === ')') {
      const frame = stack.pop();
      if (frame) {
        clause = frame.clause;
        selectDepth = frame.selectDepth;
      }
    } else if (t.text === ',' && clause === 'select' && stack.length === selectDepth) {
      newline(1);
    }
    prevTok = t;
  }
  return out.trim();
}

/** Returns [{ text, cls }] for one already-formatted line. */
export function highlightLine(line) {
  const tokens = tokenize(line);
  const nextSignificant = (i) => {
    for (let j = i + 1; j < tokens.length; j++) if (tokens[j].type !== 'space') return tokens[j];
    return null;
  };
  return tokens.map((t, i) => {
    let cls = 'tok-pun';
    if (t.type === 'comment') cls = 'tok-com';
    else if (t.type === 'string') cls = 'tok-str';
    else if (t.type === 'number') cls = 'tok-num';
    else if (t.type === 'ident') cls = 'tok-id';
    else if (t.type === 'word') {
      if (KEYWORDS.has(t.text.toUpperCase())) cls = 'tok-kw';
      else if (nextSignificant(i)?.text === '(') cls = 'tok-fn';
      else cls = 'tok-id';
    } else if (t.type === 'space') cls = '';
    return { text: t.text, cls };
  });
}