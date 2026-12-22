const obsidian = require("obsidian");
const { keymap } = require("@codemirror/view");
const { Prec } = require("@codemirror/state");
const language = require("@codemirror/language");

const ORDERED_LINE_RE = /^(\s*)(\d+)([.)])(\s+)/;
const BULLET_LINE_RE = /^(\s*)([-*+])(\s+)/;
// callout や引用の行頭の印。例: "> "、"> > "
const QUOTE_PREFIX_RE = /^(?: {0,3}>[ ]?)*/;

// 行を、行頭の引用の印「> 」と、その後ろの本文に分ける
function splitQuote(text) {
  const prefix = text.match(QUOTE_PREFIX_RE)[0];
  return {
    prefix,
    body: text.slice(prefix.length),
    depth: (prefix.match(/>/g) || []).length,
  };
}

// 行頭のインデントの幅を、タブ1つを tabSize 個のスペースとして数える
function indentWidth(text, tabSize) {
  const leading = text.match(/^\s*/)[0];
  let width = 0;
  for (const ch of leading) width += ch === "\t" ? tabSize : 1;
  return width;
}

// 行頭の空白からインデントを1段ぶん取り除く
function removeOneIndent(leading, tabSize) {
  if (leading.startsWith("\t")) return leading.slice(1);
  let count = 0;
  while (count < tabSize && leading[count] === " ") count++;
  return leading.slice(count);
}

// 指定した深さで上にある、同じ深さの番号付きの行を探す
function findPrevOrderedSibling(doc, lineNumber, quoteDepth, width, tabSize) {
  for (let i = lineNumber - 1; i >= 1; i--) {
    const { body, depth } = splitQuote(doc.line(i).text);
    if (depth !== quoteDepth) return null;
    if (body.trim() === "") continue;
    const w = indentWidth(body, tabSize);
    if (w > width) continue;
    if (w < width) return null;
    const m = body.match(ORDERED_LINE_RE);
    if (!m) return null;
    return { number: Number(m[2]), delimiter: m[3] };
  }
  return null;
}

// 下に続く同じ深さの番号付きの行を、startNumber の次から順に振り直す
function renumberFollowingSiblings(doc, lineNumber, quoteDepth, width, startNumber, tabSize) {
  const changes = [];
  let expected = startNumber + 1;
  for (let i = lineNumber + 1; i <= doc.lines; i++) {
    const line = doc.line(i);
    const { prefix, body, depth } = splitQuote(line.text);
    if (depth !== quoteDepth) break;
    if (body.trim() === "") continue;
    const w = indentWidth(body, tabSize);
    if (w > width) continue;
    if (w < width) break;
    const m = body.match(ORDERED_LINE_RE);
    if (!m) break;
    if (Number(m[2]) !== expected) {
      const numberStart = line.from + prefix.length + m[1].length;
      changes.push({ from: numberStart, to: numberStart + m[2].length, insert: String(expected) });
    }
    expected++;
  }
  return changes;
}

// Tab でインデントした行が抜けたぶん、後ろに続く同じ深さの番号付きの行の番号を詰める
function buildRenumberAfterIndent(doc, fromLine, toLine, tabSize) {
  const quoteDepth = splitQuote(doc.line(fromLine).text).depth;
  const selectedBodies = [];
  for (let i = fromLine; i <= toLine; i++) {
    const { body } = splitQuote(doc.line(i).text);
    if (body.trim() !== "") selectedBodies.push(body);
  }
  if (selectedBodies.length === 0) return [];

  const width = Math.min(...selectedBodies.map((body) => indentWidth(body, tabSize)));
  const prev = findPrevOrderedSibling(doc, fromLine, quoteDepth, width, tabSize);
  let startNumber;
  if (prev) {
    startNumber = prev.number;
  } else {
    const firstOrdered = selectedBodies
      .filter((body) => indentWidth(body, tabSize) === width)
      .map((body) => body.match(ORDERED_LINE_RE))
      .find(Boolean);
    if (!firstOrdered) return [];
    startNumber = Number(firstOrdered[2]) - 1;
  }
  return renumberFollowingSiblings(doc, toLine, quoteDepth, width, startNumber, tabSize);
}

// カーソルの位置がコードブロックの中かどうかを調べる
function isInsideCodeBlock(editorState, pos) {
  const tree = language.syntaxTree(editorState);
  let node = tree.resolveInner(pos, -1);
  while (node) {
    const name = node.type.name;
    if (
      name === "FencedCode" ||
      name === "CodeBlock" ||
      name === "fenced_code" ||
      name.includes("codeblock") ||
      name.includes("CodeBlock")
    ) {
      return true;
    }
    node = node.parent;
  }

  const doc = editorState.doc;
  const cursorLine = doc.lineAt(pos).number;
  let insideFence = false;
  for (let i = 1; i <= cursorLine; i++) {
    if (splitQuote(doc.line(i).text).body.trimStart().startsWith("```")) {
      insideFence = !insideFence;
    }
  }
  return insideFence;
}

// 1行をインデントし、番号付きの行なら先頭の「1. 」などを「- 」に置き換える
function buildLineChanges(line, indentUnit) {
  const { prefix, body } = splitQuote(line.text);
  const bodyFrom = line.from + prefix.length;
  const changes = [{ from: bodyFrom, insert: indentUnit }];
  const m = body.match(ORDERED_LINE_RE);
  if (m) {
    const markerStart = bodyFrom + m[1].length;
    const markerEnd = markerStart + m[2].length + m[3].length + m[4].length;
    changes.push({ from: markerStart, to: markerEnd, insert: "- " });
  }
  return changes;
}

class OrderedIndentToBulletPlugin extends obsidian.Plugin {
  // Tab と Shift + Tab を、Obsidian の標準の処理より先にこのプラグインで処理する
  async onload() {
    this.registerEditorExtension(
      Prec.highest(
        keymap.of([
          {
            key: "Tab",
            run: (cmView) => this.handleTab(cmView),
          },
          {
            key: "Shift-Tab",
            run: (cmView) => this.handleShiftTab(cmView),
          },
        ])
      )
    );
  }

  // Obsidian の設定から、タブ1つをスペース何個ぶんとして扱うかを読む
  getTabSize() {
    return this.app.vault.getConfig("tabSize") || 4;
  }

  // Obsidian の設定から、インデント1段ぶんの文字列を作る
  getIndentUnit() {
    const useTab = this.app.vault.getConfig("useTab");
    return useTab ? "\t" : " ".repeat(this.getTabSize());
  }

  // 選んだ行をインデントし、番号付きの行を箇条書きに変えて、後ろの番号を詰める
  handleTab(cmView) {
    const state = cmView.state;
    const sel = state.selection.main;

    if (isInsideCodeBlock(state, sel.head)) return false;

    const fromLine = state.doc.lineAt(sel.from).number;
    const toLine = state.doc.lineAt(sel.to).number;

    let hasOrdered = false;
    for (let i = fromLine; i <= toLine; i++) {
      if (ORDERED_LINE_RE.test(splitQuote(state.doc.line(i).text).body)) {
        hasOrdered = true;
        break;
      }
    }
    if (!hasOrdered) return false;

    const indentUnit = this.getIndentUnit();
    const changes = [];
    for (let i = fromLine; i <= toLine; i++) {
      changes.push(...buildLineChanges(state.doc.line(i), indentUnit));
    }
    changes.push(...buildRenumberAfterIndent(state.doc, fromLine, toLine, this.getTabSize()));

    cmView.dispatch({ changes });
    return true;
  }

  // 箇条書きの行のインデントを戻し、上に同じ深さの番号付きの行があれば番号付きの行に戻す
  handleShiftTab(cmView) {
    const state = cmView.state;
    const sel = state.selection.main;
    if (isInsideCodeBlock(state, sel.head)) return false;

    const doc = state.doc;
    const line = doc.lineAt(sel.from);
    if (doc.lineAt(sel.to).number !== line.number) return false;

    const { prefix, body, depth } = splitQuote(line.text);
    const m = body.match(BULLET_LINE_RE);
    if (!m || m[1].length === 0) return false;

    const tabSize = this.getTabSize();
    const newLeading = removeOneIndent(m[1], tabSize);
    const width = indentWidth(newLeading, tabSize);
    const prev = findPrevOrderedSibling(doc, line.number, depth, width, tabSize);
    if (!prev) return false;

    const number = prev.number + 1;
    const bodyFrom = line.from + prefix.length;
    const changes = [
      { from: bodyFrom, to: bodyFrom + m[0].length, insert: `${newLeading}${number}${prev.delimiter} ` },
      ...renumberFollowingSiblings(doc, line.number, depth, width, number, tabSize),
    ];
    cmView.dispatch({ changes });
    return true;
  }
}

module.exports = OrderedIndentToBulletPlugin;
