// Perl の正規表現を、同じ意味の JavaScript の正規表現に書き換える。
// 書き換えられない書き方には、間違った結果を出さずに PerlRegexError を投げる。

class PerlRegexError extends Error {}

// \d や \w などが表す文字の集まり。[ ] の中にそのまま書ける形にしてある
const DIGIT = "\\p{Nd}";
const WORD = "\\p{Alphabetic}\\p{M}\\p{Nd}\\p{Pc}\\p{Join_Control}";
const HORIZONTAL_SPACE = "\\t\\x20\\xa0\\u1680\\u2000-\\u200a\\u202f\\u205f\\u3000";
const VERTICAL_SPACE = "\\n\\x0b\\f\\r\\x85\\u2028\\u2029";
const SPACE = HORIZONTAL_SPACE + VERTICAL_SPACE;

const ESCAPED_SETS = { d: DIGIT, w: WORD, s: SPACE, h: HORIZONTAL_SPACE, v: VERTICAL_SPACE };

// [[:alpha:]] や \p{Alpha} の名前が表す文字の集まり
const POSIX_SETS = {
  alpha: "\\p{Alphabetic}",
  digit: DIGIT,
  alnum: `\\p{Alphabetic}${DIGIT}`,
  upper: "\\p{Uppercase}",
  lower: "\\p{Lowercase}",
  punct: "\\p{P}\\x24\\x2b\\x3c-\\x3e\\x5e\\x60\\x7c\\x7e",
  space: SPACE,
  blank: HORIZONTAL_SPACE,
  cntrl: "\\p{Cc}",
  word: WORD,
  xdigit: "0-9A-Fa-f\\uff10-\\uff19\\uff21-\\uff26\\uff41-\\uff46",
  ascii: "\\x00-\\x7f",
  graph: `[^${SPACE}\\p{Cc}\\p{Cs}\\p{Cn}]`,
  print: "[^\\p{Cc}\\p{Cs}\\p{Cn}\\u2028\\u2029]",
};

const CONTROL_CHARACTERS = { t: 0x09, n: 0x0a, r: 0x0d, f: 0x0c, e: 0x1b, a: 0x07 };

const QUANTIFIER = /[*+?]|\{[ \t]*(?:(\d+)[ \t]*(,)?[ \t]*(\d+)?|,[ \t]*(\d+))[ \t]*\}/y;

// 後ろにあるグループも \1 などで参照できるように、1回目でグループを数えて、2回目で書き換える
function compilePerlRegex(source, { ignoreCase }) {
  const expanded = expandQuotedText(source);
  const firstPass = new PerlRegexTranslator(expanded, ignoreCase, null);
  firstPass.translate();
  const translator = new PerlRegexTranslator(expanded, ignoreCase, firstPass);
  const code = translator.translate();
  const flags = `gv${ignoreCase ? "i" : ""}${translator.keepCount > 0 ? "d" : ""}`;
  try {
    return new RegExp(code, flags);
  } catch {
    throw new PerlRegexError("正規表現の書き方が正しくありません");
  }
}

// 空文字への一致は、画面に表示できないので飛ばす
function* findMatches(regex, text) {
  regex.lastIndex = 0;
  let match;
  while ((match = regex.exec(text))) {
    const end = match.index + match[0].length;
    const start = regex.hasIndices ? startAfterKeep(match) : match.index;
    if (end > start) yield { start, end };
    if (match[0] === "") regex.lastIndex += text.codePointAt(end) > 0xffff ? 2 : 1;
  }
}

// \K があるときは、最後に通った \K の位置を一致の始まりにする
function startAfterKeep(match) {
  const keepPositions = Object.entries(match.indices.groups)
    .filter(([name, indices]) => name.startsWith("keep") && indices)
    .map(([, indices]) => indices[0]);
  return Math.max(match.index, ...keepPositions);
}

// 選択した文字を、そのままの文字として探すための正規表現にする
function escapeForPerlRegex(text) {
  return text
    .trim()
    .replace(/[\\^$.|?*+()[\]{}]/g, "\\$&")
    .replace(/\s*[\n\t]\s*/g, "\\s+");
}

// \Q ... \E の中の記号に \ を付けて、ただの文字にする
function expandQuotedText(source) {
  return source.replace(/\\Q([^]*?)(?:\\E|$)|\\E|\\[^]/g, (whole, quoted) => {
    if (quoted !== undefined) return quoted.replace(/[\x00-\x7f]/g, (char) => (/\w/.test(char) ? char : `\\${char}`));
    return whole === "\\E" ? "" : whole;
  });
}

function toLiteral(codePoint) {
  const char = String.fromCodePoint(codePoint);
  return /[A-Za-z0-9_]|[^\x00-\x7f]/.test(char) ? char : `\\u{${codePoint.toString(16)}}`;
}

function toCodePoint(digits, radix) {
  const codePoint = digits ? parseInt(digits, radix) : 0;
  if (codePoint > 0x10ffff) throw new PerlRegexError("文字コードが大きすぎます");
  return codePoint;
}

function limitToAscii(set) {
  return `[[${set}]&&[\\x00-\\x7f]]`;
}

// Perl では大文字・小文字の違いや Script= の省略が許されるので、JavaScript で通る名前を順に試す
function translateProperty(rawName) {
  const name = rawName.trim();
  const posixName = name.toLowerCase().replace(/^(?:is_?)?(?:x?posix)?/, "");
  if (posixName === "any") return "\\p{Any}";
  if (posixName === "l&") return "\\p{LC}";
  if (Object.hasOwn(POSIX_SETS, posixName)) {
    return /^(?:is_?)?posix/i.test(name) ? limitToAscii(POSIX_SETS[posixName]) : POSIX_SETS[posixName];
  }

  const baseName = name.replace(/^is_?/i, "").replace(/\s*[=:]\s*/, "=");
  const titleCase = baseName.toLowerCase().replace(/(^|[=_\s-])([a-z])/g, (_, separator, letter) =>
    (separator === "=" || separator === "" ? separator : "_") + letter.toUpperCase()
  );
  const lowerKey = titleCase.replace(/^[^=]+=/, (key) => key.toLowerCase());
  const candidates = [baseName, titleCase, lowerKey].flatMap((candidate) =>
    candidate.includes("=") ? [candidate] : [candidate, `Script_Extensions=${candidate}`]
  );
  const valid = candidates.find(isValidProperty);
  if (!valid) throw new PerlRegexError(`\\p{${name}} には対応していません`);
  return `\\p{${valid}}`;
}

function isValidProperty(name) {
  try {
    new RegExp(`\\P{${name}}`, "v");
    return true;
  } catch {
    return false;
  }
}

class PerlRegexTranslator {
  constructor(source, ignoreCase, firstPass) {
    this.source = source;
    this.position = 0;
    this.ignoreCase = ignoreCase;
    this.firstPass = firstPass;
    this.groupCount = 0;
    this.groupNumbersByName = new Map();
    this.atomicCount = 0;
    this.keepCount = 0;
    this.lookbehindDepth = 0;
  }

  // 検索では行ごとに ^ と $ を使いたいので、Perl の m オプションを最初から付けておく
  translate() {
    const flags = { i: this.ignoreCase, m: true, s: false, x: false, xx: false, n: false, a: false };
    const code = this.parseAlternation(flags);
    if (!this.isAtEnd()) throw new PerlRegexError("対応する ( がない ) があります");
    return code;
  }

  isAtEnd() {
    return this.position >= this.source.length;
  }

  peek() {
    return this.source[this.position];
  }

  eat(text) {
    if (!this.source.startsWith(text, this.position)) return false;
    this.position += text.length;
    return true;
  }

  match(stickyRegex) {
    stickyRegex.lastIndex = this.position;
    const found = stickyRegex.exec(this.source);
    if (found) this.position += found[0].length;
    return found;
  }

  nextCodePoint() {
    const codePoint = this.source.codePointAt(this.position);
    this.position += codePoint > 0xffff ? 2 : 1;
    return codePoint;
  }

  // (?| ... ) の中では、| で分けたそれぞれの部分でグループの番号を同じところから数え直す
  parseAlternation(flags, { resetsNumbers = false } = {}) {
    const firstNumber = this.groupCount;
    let highestNumber = firstNumber;
    const branches = [];
    do {
      if (resetsNumbers) this.groupCount = firstNumber;
      branches.push(this.parseBranch(flags));
      highestNumber = Math.max(highestNumber, this.groupCount);
    } while (this.eat("|"));
    this.groupCount = highestNumber;
    return branches.join("|");
  }

  parseBranch(flags) {
    let code = "";
    for (;;) {
      this.skipIgnoredText(flags);
      if (this.isAtEnd() || this.peek() === "|" || this.peek() === ")") return code;
      const atom = this.eat("(") ? this.parseGroup(flags) : this.parseLeaf(flags);
      if (atom) code += this.parseQuantifier(atom, flags);
    }
  }

  skipIgnoredText(flags) {
    if (flags.x) this.match(/(?:\s+|#[^\n]*)+/y);
  }

  parseQuantifier(atom, flags) {
    this.skipIgnoredText(flags);
    const quantifier = this.match(QUANTIFIER);
    if (!quantifier) return atom.code;

    const [symbol, min, comma, max, onlyMax] = quantifier;
    const repeat = symbol.length === 1 ? symbol : onlyMax ? `{0,${onlyMax}}` : `{${min}${comma ?? ""}${max ?? ""}}`;
    if (onlyMax === undefined && max !== undefined && Number(min) > Number(max)) {
      throw new PerlRegexError(`${symbol} の回数の大小が逆です`);
    }

    const target = atom.isAssertion ? `(?:${atom.code})` : atom.code;
    const isPossessive = this.eat("+");
    const isLazy = !isPossessive && this.eat("?");
    if (this.match(QUANTIFIER)) throw new PerlRegexError("* や + などの繰り返しが続けて書かれています");
    if (isPossessive) return this.toAtomic(target + repeat);
    return target + repeat + (isLazy ? "?" : "");
  }

  // JavaScript には後戻りしないグループがないので、先読みで一致させた文字をもう一度読む形で同じ動きにする
  toAtomic(code) {
    if (this.lookbehindDepth > 0) throw new PerlRegexError("後読みの中の (?>...) や ++ には対応していません");
    const name = `atomic${++this.atomicCount}`;
    return `(?:(?=(?<${name}>${code}))\\k<${name}>)`;
  }

  parseLeaf(flags) {
    const leaf = this.parseLeafWithoutCase(flags);
    if (flags.i === this.ignoreCase) return leaf;
    return { ...leaf, code: `(?${flags.i ? "i" : "-i"}:${leaf.code})` };
  }

  parseLeafWithoutCase(flags) {
    if (this.match(QUANTIFIER)) throw new PerlRegexError("* や + などの繰り返しの前に文字がありません");
    if (this.eat("[")) return { code: this.parseClass(flags) };
    if (this.eat(".")) return { code: flags.s ? "[^]" : "[^\\n]" };
    if (this.eat("^")) return { code: flags.m ? "(?:^|(?<=\\n)(?!$))" : "^", isAssertion: true };
    if (this.eat("$")) return { code: flags.m ? "(?=\\n|$)" : "(?=\\n?$)", isAssertion: true };
    if (this.eat("\\")) return this.parseEscape(flags);
    return { code: toLiteral(this.nextCodePoint()) };
  }

  parseEscape(flags) {
    if (this.isAtEnd()) throw new PerlRegexError("\\ の後ろに文字がありません");

    const reference = this.parseBackreference();
    if (reference !== null) return { code: reference };
    const set = this.parseSetEscape(flags);
    if (set !== null) return { code: `[${set}]` };
    const codePoint = this.parseCharacterEscape();
    if (codePoint !== null) return { code: toLiteral(codePoint) };
    return this.parseAssertionEscape(flags) ?? { code: toLiteral(this.nextCodePoint()) };
  }

  parseAssertionEscape(flags) {
    const unsupported = this.match(/[GX]|[bB]\{|N\{|[LUlu]/y);
    if (unsupported) throw new PerlRegexError(`\\${unsupported[0]} には対応していません`);

    const word = flags.a ? limitToAscii(WORD) : `[${WORD}]`;
    if (this.eat("b")) return { code: `(?:(?<=${word})(?!${word})|(?<!${word})(?=${word}))`, isAssertion: true };
    if (this.eat("B")) return { code: `(?:(?<=${word})(?=${word})|(?<!${word})(?!${word}))`, isAssertion: true };
    if (this.eat("A")) return { code: "^", isAssertion: true };
    if (this.eat("z")) return { code: "$", isAssertion: true };
    if (this.eat("Z")) return { code: "(?=\\n?$)", isAssertion: true };
    if (this.eat("K")) return { code: `(?<keep${++this.keepCount}>)`, isAssertion: true };
    if (this.eat("N")) return { code: "[^\\n]" };
    if (this.eat("R")) return { code: `(?:\\r\\n|(?!\\r\\n)[${VERTICAL_SPACE}])` };
    return null;
  }

  // \10 以上は、その番号のグループがなければ8進数の文字コードとして読む
  parseBackreference() {
    const start = this.position;
    const plain = this.match(/[1-9]\d*/y);
    if (plain) {
      const number = Number(plain[0]);
      if (number < 10 || (this.firstPass && number <= this.firstPass.groupCount)) return this.referTo(number);
      this.position = start;
      return null;
    }

    const byNumber = this.match(/g(?:\{\s*(-?\d+)\s*\}|(-?\d+))/y);
    if (byNumber) {
      const number = Number(byNumber[1] ?? byNumber[2]);
      return this.referTo(number < 0 ? this.groupCount + 1 + number : number);
    }

    const byName = this.match(/[gk]\{\s*([A-Za-z_]\w*)\s*\}|k<([A-Za-z_]\w*)>|k'([A-Za-z_]\w*)'/y);
    return byName ? this.referToName(byName[1] ?? byName[2] ?? byName[3]) : null;
  }

  referTo(number) {
    if (!this.firstPass) return "";
    if (number < 1 || number > this.firstPass.groupCount) throw new PerlRegexError(`${number} 番目のグループがありません`);
    return `\\k<group${number}>`;
  }

  referToName(name) {
    if (!this.firstPass) return "";
    const numbers = this.firstPass.groupNumbersByName.get(name);
    if (!numbers) throw new PerlRegexError(`${name} という名前のグループがありません`);
    return `(?:${[...numbers].map((number) => this.referTo(number)).join("")})`;
  }

  parseSetEscape(flags) {
    const property = this.match(/([pP])(?:\{(\^?)([^}]*)\}|([A-Za-z]))/y);
    if (property) {
      const [, letter, caret, name, shortName] = property;
      const set = translateProperty(name ?? shortName);
      const isNegated = (letter === "P") !== (caret === "^");
      return isNegated ? `[^${set}]` : set;
    }

    const escaped = this.match(/[dwshvDWSHV]/y);
    if (!escaped) return null;
    const letter = escaped[0].toLowerCase();
    const set = flags.a && "dws".includes(letter) ? limitToAscii(ESCAPED_SETS[letter]) : ESCAPED_SETS[letter];
    return escaped[0] === letter ? set : `[^${set}]`;
  }

  parseCharacterEscape() {
    const hex = this.match(/(?:x|N\{U\+(?=[0-9A-Fa-f]+\}))(?:\{\s*([0-9A-Fa-f]*)\s*\}|([0-9A-Fa-f]+)\}|([0-9A-Fa-f]{0,2}))/y);
    if (hex) return toCodePoint(hex[1] ?? hex[2] ?? hex[3], 16);
    const octal = this.match(/o\{\s*([0-7]+)\s*\}|([0-7]{1,3})/y);
    if (octal) return toCodePoint(octal[1] ?? octal[2], 8);
    const control = this.match(/c([\x40-\x7f])/y);
    if (control) return control[1].toUpperCase().charCodeAt(0) ^ 0x40;
    const named = this.match(/[tnrfea]/y);
    return named ? CONTROL_CHARACTERS[named[0]] : null;
  }

  parseClass(flags) {
    const isNegated = this.eat("^");
    const items = [];
    const start = this.position;
    while (this.position === start || this.peek() !== "]") {
      if (this.isAtEnd()) throw new PerlRegexError("[ が ] で閉じられていません");
      if (flags.xx && this.match(/[ \t]+/y)) continue;
      items.push(this.parseClassRange(flags));
    }
    this.eat("]");
    return `[${isNegated ? "^" : ""}${items.join("")}]`;
  }

  parseClassRange(flags) {
    const first = this.parseClassItem(flags);
    const hasRange = first.codePoint !== undefined && this.match(/-(?=[^\]])/y);
    if (!hasRange) return first.code;

    const last = this.parseClassItem(flags);
    if (last.codePoint === undefined) return first.code + toLiteral(0x2d) + last.code;
    if (first.codePoint > last.codePoint) throw new PerlRegexError("[ ] の中の範囲の順番が逆です");
    return `${first.code}-${last.code}`;
  }

  parseClassItem(flags) {
    const posix = this.match(/\[:(\^?)(\w+):\]/y);
    if (posix) return { code: this.translatePosixClass(posix[2], posix[1] === "^", flags) };
    if (!this.eat("\\")) return this.toClassCharacter(this.nextCodePoint());

    if (this.isAtEnd()) throw new PerlRegexError("[ が ] で閉じられていません");
    if (this.eat("b")) return this.toClassCharacter(0x08);
    const set = this.parseSetEscape(flags);
    if (set !== null) return { code: set };
    const codePoint = this.parseCharacterEscape();
    if (codePoint !== null) return this.toClassCharacter(codePoint);
    const unsupported = this.match(/[NRX]/y);
    if (unsupported) throw new PerlRegexError(`[ ] の中の \\${unsupported[0]} には対応していません`);
    return this.toClassCharacter(this.nextCodePoint());
  }

  toClassCharacter(codePoint) {
    return { code: toLiteral(codePoint), codePoint };
  }

  translatePosixClass(name, isNegated, flags) {
    if (!Object.hasOwn(POSIX_SETS, name)) throw new PerlRegexError(`[:${name}:] という名前はありません`);
    const set = flags.a ? limitToAscii(POSIX_SETS[name]) : POSIX_SETS[name];
    return isNegated ? `[^${set}]` : set;
  }

  // 文字に一致する部分を持たない (?i) や (?#...) のときは null を返す
  parseGroup(flags) {
    if (this.peek() === "*") throw new PerlRegexError("(*...) には対応していません");
    if (!this.eat("?")) return flags.n ? this.parseGroupBody("(?:", flags) : this.parseCapture(flags);
    if (this.match(/#[^)]*\)/y)) return null;

    if (this.eat(":")) return this.parseGroupBody("(?:", flags);
    if (this.eat("|")) return this.parseGroupBody("(?:", flags, { resetsNumbers: true });
    if (this.eat(">")) return { code: this.toAtomic(this.parseGroupBody("(?:", flags).code) };
    if (this.eat("=")) return { ...this.parseGroupBody("(?=", flags), isAssertion: true };
    if (this.eat("!")) return { ...this.parseGroupBody("(?!", flags), isAssertion: true };
    if (this.eat("<=")) return this.parseLookbehind("(?<=", flags);
    if (this.eat("<!")) return this.parseLookbehind("(?<!", flags);

    const named = this.match(/P?<([A-Za-z_]\w*)>|'([A-Za-z_]\w*)'/y);
    if (named) return this.parseCapture(flags, named[1] ?? named[2]);
    const reference = this.match(/P=([A-Za-z_]\w*)\)/y);
    if (reference) return { code: this.referToName(reference[1]) };

    const inlineFlags = this.match(/(\^?)([a-z]*)(?:-([a-z]*))?([:)])/y);
    if (!inlineFlags) throw this.unsupportedGroupError();
    const [, caret, enabled, disabled, terminator] = inlineFlags;
    if (terminator === ":") {
      return this.parseGroupBody("(?:", this.changeFlags({ ...flags }, caret, enabled, disabled));
    }
    this.changeFlags(flags, caret, enabled, disabled);
    return null;
  }

  parseGroupBody(opening, flags, options) {
    const body = this.parseAlternation({ ...flags }, options);
    if (!this.eat(")")) throw new PerlRegexError("( が ) で閉じられていません");
    return { code: `${opening}${body})` };
  }

  parseCapture(flags, name) {
    const number = ++this.groupCount;
    if (name) {
      if (!this.groupNumbersByName.has(name)) this.groupNumbersByName.set(name, new Set());
      this.groupNumbersByName.get(name).add(number);
    }
    return this.parseGroupBody(`(?<group${number}>`, flags);
  }

  parseLookbehind(opening, flags) {
    this.lookbehindDepth++;
    const group = this.parseGroupBody(opening, flags);
    this.lookbehindDepth--;
    return { ...group, isAssertion: true };
  }

  changeFlags(flags, caret, enabled, disabled = "") {
    const unknown = (enabled + disabled).match(/[^imsxnaupld]/);
    if (unknown) throw new PerlRegexError(`(?${unknown[0]}) というオプションはありません`);

    if (caret) Object.assign(flags, { i: false, m: false, s: false, x: false, xx: false, n: false });
    for (const letter of enabled) flags[letter] = true;
    if (enabled.includes("x")) flags.xx = enabled.includes("xx");
    for (const letter of disabled) flags[letter] = false;
    if (disabled.includes("x")) flags.xx = false;
    return flags;
  }

  unsupportedGroupError() {
    if (this.match(/R|[+-]?\d|&|P>/y)) return new PerlRegexError("(?R) や (?1) などの再帰には対応していません");
    if (this.match(/\(/y)) return new PerlRegexError("(?(条件)...) には対応していません");
    if (this.match(/\??\{/y)) return new PerlRegexError("(?{...}) には対応していません");
    return new PerlRegexError("(? の後ろの書き方が正しくありません");
  }
}
