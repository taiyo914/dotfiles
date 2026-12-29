const obsidian = require("obsidian");
const { Decoration, EditorView, GutterMarker, ViewPlugin, WidgetType, gutterLineClass, keymap } = require("@codemirror/view");
const { Annotation, EditorState, EditorSelection, Prec, RangeSet, StateEffect, StateField, Transaction } = require("@codemirror/state");
const { syntaxTree } = require("@codemirror/language");
const { defaultKeymap } = require("@codemirror/commands");

// callout の 1 行目。例: "> [!note] タイトル"、"> [!memo|nt]"、"> [!tip]- 折りたたみ"
const HEADER_RE = /^> ?\[!([^\]]+)\]([+-]?)(?:[ \t]+|$)/;
// 行頭の "> "（"> " が 1 つだけの callout を対象にする。入れ子の callout は外側だけ扱う）
const PREFIX_RE = /^> ?/;
// 本文の先頭にある字下げとリスト記号。折り返した 2 行目以降の位置を揃えるために幅を測る
const INDENT_RE = /^[ \t]*(?:(?:[-*+]|\d+[.)])[ \t]+)?/;

// 本文の行の書き方。"> " を取り除いた後の文字に当てはめる
// リスト記号。例: "- "、"  * "、"1. "
const LIST_RE = /^([ \t]*)([-*+]|\d+[.)])([ \t]+|$)/;
// リスト記号の後ろのチェックボックス。例: "[ ] "、"[x] "
const TASK_RE = /^\[(.)\](?=[ \t]|$)/;
// 見出し。例: "## 見出し"
const HEADING_RE = /^(#{1,6})[ \t]+/;
// 区切り線。例: "---"、"***"、"- - -"
const HR_RE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
// コードブロックの始まりと終わり。例: "```js"、"~~~"
const FENCE_OPEN_RE = /^[ \t]*(`{3,}|~{3,})/;
const FENCE_CLOSE_RE = /^[ \t]*(`{3,}|~{3,})[ \t]*$/;
// 表の 2 行目。例: "| - | :-: |"
const TABLE_DELIMITER_RE = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
// 1 行まるごとの埋め込み。例: "![[ノート]]"、"![](画像.png)"
const EMBED_RE = /^[ \t]*(?:!\[\[[^\]]+\]\]|!\[[^\]]*\]\([^)]+\))[ \t]*$/;
// タイトルを消す callout の指定。例: "> [!memo|nt]"（callout-appearance.css と同じ）
const NO_TITLE_METADATA = ["notitle", "nt"];

function isLivePreview(state) {
  return state.field(obsidian.editorLivePreviewField, false) === true;
}

function quotePrefixLength(text) {
  const match = text.match(PREFIX_RE);
  return match ? match[0].length : 0;
}

// 行頭の "> " を除いた本文の文字
function lineContent(line) {
  return line.text.slice(quotePrefixLength(line.text));
}

function isInCodeBlock(state, pos) {
  return /codeblock/.test(syntaxTree(state).resolveInner(pos, 1).name);
}

// lineNumber の行を含む、">" で始まる行のまとまりを返す
function findQuoteBlock(doc, lineNumber) {
  if (!doc.line(lineNumber).text.startsWith(">")) return null;
  let first = lineNumber;
  while (first > 1 && doc.line(first - 1).text.startsWith(">")) first--;
  let last = lineNumber;
  while (last < doc.lines && doc.line(last + 1).text.startsWith(">")) last++;
  return { first, last };
}

// 引用のまとまりが callout なら、種類やタイトルを付けて返す。
// callout でなければ（コードブロックの中に書かれた "> [!note]" も含む）null を返す
function parseCallout(state, block) {
  const firstLine = state.doc.line(block.first);
  const match = firstLine.text.match(HEADER_RE);
  if (!match) return null;
  if (isInCodeBlock(state, firstLine.from)) return null;

  const [type, metadata = ""] = match[1].split("|");
  return {
    first: block.first,
    last: block.last,
    type: type.trim().toLowerCase(),
    metadata: metadata.trim(),
    titleStart: match[0].length,
  };
}

function findCallout(state, lineNumber) {
  const block = findQuoteBlock(state.doc, lineNumber);
  return block ? parseCallout(state, block) : null;
}

// 選択範囲が from から to までのどこかにかかっているか（端に触れているだけでもかかっているとみなす）
function selectionTouches(state, from, to) {
  return state.selection.ranges.some((range) => range.from <= to && range.to >= from);
}

// --- エディタのフォーカス ---
// Obsidian は、エディタからフォーカスが外れると callout を表示用の見た目に戻す。
// どの callout が引用の行のまま見えているかを state から判断できるように、フォーカスの有無を state に持たせる。

const setEditorFocus = StateEffect.define();

const editorFocusField = StateField.define({
  create: () => false,
  update(hasFocus, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setEditorFocus)) hasFocus = effect.value;
    }
    return hasFocus;
  },
});

// update の中では dispatch できないので、queueMicrotask で update が終わった直後に伝える
const syncEditorFocusPlugin = ViewPlugin.fromClass(
  class {
    constructor(view) {
      this.view = view;
      this.sync();
    }

    update(update) {
      if (update.focusChanged) this.sync();
    }

    sync() {
      queueMicrotask(() => {
        if (this.destroyed) return;
        const hasFocus = this.view.hasFocus;
        if (this.view.state.field(editorFocusField) === hasFocus) return;
        this.view.dispatch({ effects: setEditorFocus.of(hasFocus) });
      });
    }

    destroy() {
      this.destroyed = true;
    }
  }
);

// --- マウスのボタン ---
// Obsidian は、エディタの中でマウスのボタンを押しているあいだ、callout の見た目を切り替えない。
// カーソルが callout から出ても、ボタンを離して少したつまでは引用の行のまま残る。
// そのあいだに編集中の見た目を外すと、ふつうの引用が一瞬見えるので、ボタンを押しているエディタを覚えておく。

const pressedEditors = new WeakSet();

// 押したとみなす条件と、離したとみなすイベントは、Obsidian と同じにしている
const trackMousePressPlugin = ViewPlugin.fromClass(
  class {
    constructor(view) {
      this.view = view;
      this.listeners = new AbortController();
      const options = { capture: true, signal: this.listeners.signal };
      view.scrollDOM.addEventListener("mousedown", (event) => this.press(event), options);
    }

    press(event) {
      if (event.button !== 0 || isOnScrollbar(this.view, event)) return;
      pressedEditors.add(this.view);

      this.releaseListeners?.abort();
      this.releaseListeners = new AbortController();
      const options = { capture: true, signal: this.releaseListeners.signal };
      const doc = this.view.scrollDOM.ownerDocument;
      doc.addEventListener("mouseup", (upEvent) => upEvent.button === 0 && this.release(), options);
      doc.addEventListener("drag", () => this.release(), options);
    }

    release() {
      pressedEditors.delete(this.view);
      this.releaseListeners?.abort();
    }

    destroy() {
      this.release();
      this.listeners.abort();
    }
  }
);

function isMousePressed(state) {
  const view = state.field(obsidian.editorEditorField, false);
  return Boolean(view) && pressedEditors.has(view);
}

// Obsidian が表示用の見た目にせず、引用の行のまま見せている callout を上から順に返す。
// Obsidian は、エディタにフォーカスがあって、選択範囲が callout にかかっているときにそうする
function findEditingCallouts(state) {
  if (!isLivePreview(state) || !state.field(editorFocusField, false)) return [];
  const callouts = [];
  for (const range of state.selection.ranges) {
    const endLine = state.doc.lineAt(range.to).number;
    for (let n = state.doc.lineAt(range.from).number; n <= endLine; n++) {
      const block = findQuoteBlock(state.doc, n);
      if (!block) continue;
      n = block.last;
      const callout = parseCallout(state, block);
      if (callout && !callouts.some((c) => c.first === callout.first)) callouts.push(callout);
    }
  }
  return callouts.sort((a, b) => a.first - b.first);
}

// --- まとめて表示用の見た目にする部分 ---
// コードブロック、数式、表、入れ子の引用、埋め込みは、callout の外ではまとめて表示用の見た目になる。
// callout の中でも同じように、カーソルが入っていないときは Markdown を表示用の見た目に変えたものを見せる。

// callout の本文から、まとめて表示用の見た目にする部分を探して、行番号の範囲を返す
function findRenderedBlocks(doc, callout) {
  const content = (n) => lineContent(doc.line(n));
  const blocks = [];
  for (let n = callout.first + 1; n <= callout.last; n++) {
    const last = renderedBlockEnd(content, n, callout.last);
    if (last === null) continue;
    blocks.push({ first: n, last, isTable: startsTable(content, n, callout.last) });
    n = last;
  }
  return blocks;
}

// n 行目から始まる、まとめて表示用の見た目にする部分の最後の行番号を返す。n 行目から始まらなければ null
function renderedBlockEnd(content, n, lastLine) {
  const text = content(n);

  const fence = text.match(FENCE_OPEN_RE);
  if (fence) {
    for (let m = n + 1; m <= lastLine; m++) {
      const close = content(m).match(FENCE_CLOSE_RE);
      if (close && close[1][0] === fence[1][0] && close[1].length >= fence[1].length) return m;
    }
    return lastLine;
  }

  const trimmed = text.trim();
  if (trimmed.startsWith("$$")) {
    if (trimmed.length > 4 && trimmed.endsWith("$$")) return n;
    for (let m = n + 1; m <= lastLine; m++) {
      if (content(m).trim().endsWith("$$")) return m;
    }
    return null;
  }

  if (text.startsWith(">")) {
    let m = n;
    while (m < lastLine && content(m + 1).startsWith(">")) m++;
    return m;
  }

  if (EMBED_RE.test(text)) return n;

  if (startsTable(content, n, lastLine)) {
    let m = n + 1;
    while (m < lastLine && content(m + 1).includes("|")) m++;
    return m;
  }

  return null;
}

// n 行目が表の見出しの行で、次の行が区切りの行か
function startsTable(content, n, lastLine) {
  if (!content(n).includes("|") || n >= lastLine) return false;
  const delimiter = content(n + 1);
  return delimiter.includes("|") && TABLE_DELIMITER_RE.test(delimiter);
}

// 表示用の見た目に変えた部分の後始末に使う。widget の DOM から、表示に使った Component を引く
const renderedBlockComponents = new WeakMap();

class RenderedBlockWidget extends WidgetType {
  constructor(markdown, callout, isLast, app, sourcePath) {
    super();
    this.markdown = markdown;
    this.type = callout.type;
    this.metadata = callout.metadata;
    this.isLast = isLast;
    this.app = app;
    this.sourcePath = sourcePath;
  }

  eq(other) {
    return (
      other.markdown === this.markdown &&
      other.type === this.type &&
      other.metadata === this.metadata &&
      other.isLast === this.isLast &&
      other.sourcePath === this.sourcePath
    );
  }

  toDOM(view) {
    const blockEl = view.contentDOM.ownerDocument.createElement("div");
    blockEl.className = "callout cm-callout-edit cm-callout-edit-block";
    if (this.isLast) blockEl.classList.add("cm-callout-edit-last");
    blockEl.setAttribute("data-callout", this.type);
    blockEl.setAttribute("data-callout-metadata", this.metadata);
    const contentEl = blockEl.createDiv({ cls: "markdown-rendered cm-callout-edit-rendered" });

    const component = new obsidian.Component();
    component.load();
    renderedBlockComponents.set(blockEl, component);
    obsidian.MarkdownRenderer.render(this.app, this.markdown, contentEl, this.sourcePath, component).then(() => {
      if (renderedBlockComponents.has(blockEl)) this.onRendered(view, blockEl, contentEl);
    });

    blockEl.addEventListener("mousedown", (event) => handleRenderedBlockMouseDown(view, blockEl, contentEl, event));
    blockEl.addEventListener("click", (event) => handleRenderedBlockLinkClick(this.app, this.sourcePath, event));
    return blockEl;
  }

  onRendered() {}

  destroy(blockEl) {
    renderedBlockComponents.get(blockEl)?.unload();
    renderedBlockComponents.delete(blockEl);
  }

  ignoreEvent() {
    return true;
  }
}

// 表示用の見た目に変えた部分の Markdown。入れ子の引用も表示できるように、行頭の "> " を 1 つだけ取り除く
function renderedBlockMarkdown(doc, block) {
  const lines = [];
  for (let n = block.first; n <= block.last; n++) lines.push(lineContent(doc.line(n)));
  return lines.join("\n");
}

function renderedBlockDecoration(state, callout, block) {
  const info = state.field(obsidian.editorInfoField, false);
  const widget = new RenderedBlockWidget(
    renderedBlockMarkdown(state.doc, block),
    callout,
    block.last === callout.last,
    info?.app ?? window.app,
    info?.file?.path ?? ""
  );
  return Decoration.replace({ widget, block: true });
}

// --- 表のセルの編集 ---
// callout の外の表と同じように、表は表示用の見た目のままにして、クリックしたセルだけを小さなエディタで編集する。
// セルのエディタで打った文字は、そのまま Markdown のセルの部分に書き込む。

// 編集しているセル。tablePos は表の 1 行目の先頭の位置、row は見出しを 0 とした行の番号（区切りの行は数えない）
const setActiveTableCell = StateEffect.define();

// セルのエディタと Markdown のエディタのあいだで、相手から来た変更を送り返さないための印
const fromCellEditor = Annotation.define();
const fromMainEditor = Annotation.define();

// Markdown のエディタから、いま開いているセルのエディタを引く
const cellEditors = new WeakMap();
// 表の widget の DOM から、その中に置いたセルのエディタを引く
const cellEditorsByBlock = new WeakMap();

// 表の 1 行を "|" で区切って、セルごとの範囲を返す。位置は text の先頭からの文字数。
// from と to はセルの中身（前後の空白を除く）の範囲。中身が空なら、区切りの後ろの空白 1 つの後ろを指す
function splitTableRow(text) {
  const pipes = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\\") i++;
    else if (text[i] === "|") pipes.push(i);
  }
  const bounds = [-1, ...pipes, text.length];
  let segments = bounds.slice(0, -1).map((bound, i) => ({ start: bound + 1, end: bounds[i + 1] }));
  if (pipes.length > 0 && !text.slice(0, pipes[0]).trim()) segments = segments.slice(1);
  if (pipes.length > 0 && !text.slice(pipes[pipes.length - 1] + 1).trim()) segments = segments.slice(0, -1);
  return segments.map(({ start, end }) => {
    const raw = text.slice(start, end);
    const trimmed = raw.trim();
    const from = trimmed ? start + raw.length - raw.trimStart().length : start + Math.min(1, end - start);
    return { from, to: from + trimmed.length };
  });
}

function tableRowLine(block, row) {
  return row === 0 ? block.first : block.first + 1 + row;
}

function tableRowCount(block) {
  return block.last - block.first;
}

function tableColumnCount(doc, block) {
  return splitTableRow(lineContent(doc.line(block.first))).length;
}

// tablePos から始まる callout の中の表を返す
function findTableAt(state, tablePos) {
  const first = state.doc.lineAt(tablePos).number;
  const callout = findCallout(state, first);
  if (!callout) return null;
  return findRenderedBlocks(state.doc, callout).find((block) => block.first === first && block.isTable) ?? null;
}

// セルの中身の、Markdown での範囲を返す。行にそのセルが書かれていなければ null
function tableCellRange(state, cell) {
  const block = findTableAt(state, cell.tablePos);
  if (!block || cell.row >= tableRowCount(block)) return null;
  const line = state.doc.line(tableRowLine(block, cell.row));
  const contentStart = line.from + quotePrefixLength(line.text);
  const range = splitTableRow(line.text.slice(contentStart - line.from))[cell.col];
  return range ? { from: contentStart + range.from, to: contentStart + range.to } : null;
}

function activeCellRange(state) {
  const cell = state.field(activeTableCellField, false);
  return cell ? tableCellRange(state, cell) : null;
}

function selectionInTable(state, cell) {
  const block = findTableAt(state, cell.tablePos);
  if (!block) return false;
  const { from, to } = state.selection.main;
  return from >= state.doc.line(block.first).from && to <= state.doc.line(block.last).to;
}

const activeTableCellField = StateField.define({
  create: () => null,
  update(cell, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setActiveTableCell)) return effect.value;
    }
    if (!cell) return null;
    if (tr.docChanged) cell = { ...cell, tablePos: tr.changes.mapPos(cell.tablePos, -1) };
    if (!tableCellRange(tr.state, cell)) return null;
    // 表の外をクリックしたときなどは、セルの編集を終える
    if (tr.selection && !tr.annotation(fromCellEditor) && !selectionInTable(tr.state, cell)) return null;
    return cell;
  },
});

// セルのエディタにフォーカスがあると、CodeMirror はその選択範囲を読んで、Markdown のエディタのカーソルを表の先頭へ動かしてしまう。
// その動きを止めて、Markdown のエディタのカーソルを編集中のセルの中に残す
const keepCursorInActiveCell = EditorState.transactionFilter.of((tr) => {
  if (!tr.selection || tr.docChanged || tr.annotation(fromCellEditor)) return tr;
  if (tr.effects.some((effect) => effect.is(setActiveTableCell))) return tr;
  const cell = tr.startState.field(activeTableCellField, false);
  if (!cell || !selectionInTable(tr.state, cell)) return tr;
  return { effects: tr.effects };
});

// 行の終わりのほうのセルが書かれていない行に、空のセルを足す変更を返す。足す必要がなければ null
function padTableRow(state, cell) {
  const block = findTableAt(state, cell.tablePos);
  if (!block || cell.row >= tableRowCount(block)) return null;
  const line = state.doc.line(tableRowLine(block, cell.row));
  const content = lineContent(line);
  const missing = cell.col - splitTableRow(content).length + 1;
  if (missing <= 0) return null;
  const closed = /\|[ \t]*$/.test(content);
  return { from: line.to, insert: (closed ? "" : " |") + "  |".repeat(missing) };
}

// セルを開く前に、そのセルが行に書かれていなければ足して、カーソルを置く位置を返す。
// place には、セルの中身を受け取ってカーソルを置く位置（中身の先頭からの文字数）を返す関数を渡す
function prepareCell(main, cell, place) {
  const padding = padTableRow(main.state, cell);
  if (padding) main.dispatch({ changes: padding, annotations: fromCellEditor.of(true) });
  const range = tableCellRange(main.state, cell);
  if (!range) return null;
  const text = main.state.sliceDoc(range.from, range.to);
  return range.from + Math.max(0, Math.min(text.length, place(text)));
}

function activateCell(main, cell, anchor, head = anchor) {
  main.dispatch({
    selection: { anchor, head },
    effects: setActiveTableCell.of(cell),
    annotations: fromCellEditor.of(true),
  });
}

function openCell(main, cell, place) {
  const pos = prepareCell(main, cell, place);
  if (pos === null) return false;
  activateCell(main, cell, pos);
  return true;
}

const cellStart = () => 0;
const cellEnd = (text) => text.length;

// 表の最後に空の行を足す
function appendTableRow(main, block) {
  const doc = main.state.doc;
  const lastLine = doc.line(block.last);
  const prefix = lastLine.text.slice(0, quotePrefixLength(lastLine.text));
  const insert = "\n" + prefix + "|" + "  |".repeat(tableColumnCount(doc, block));
  main.dispatch({ changes: { from: lastLine.to, insert }, annotations: fromCellEditor.of(true) });
}

// セルのエディタを閉じて、Markdown のエディタの pos にカーソルを置く
function leaveTable(main, pos) {
  // 先に Markdown のエディタへフォーカスを移す。セルのエディタが消えてフォーカスがどこにもなくなると、
  // Obsidian が callout を表示用の見た目に戻してしまうため
  main.focus();
  main.dispatch({ selection: { anchor: pos }, effects: setActiveTableCell.of(null), scrollIntoView: true });
}

// 表の前の行の末尾、または表の後ろの行の先頭へ出る
function leaveTableVertically(main, block, forward) {
  const doc = main.state.doc;
  if (!forward) return leaveTable(main, doc.line(block.first - 1).to);
  if (block.last === doc.lines) return leaveTable(main, doc.line(block.last).to);
  const next = doc.line(block.last + 1);
  leaveTable(main, next.from + quotePrefixLength(next.text));
}

// Tab: 右のセルへ動く。行の最後のセルなら次の行の最初のセルへ動き、表の最後のセルなら行を足す
function moveToNextCell(main, addRow) {
  const cell = main.state.field(activeTableCellField);
  const block = findTableAt(main.state, cell.tablePos);
  if (cell.col + 1 < tableColumnCount(main.state.doc, block)) return openCell(main, { ...cell, col: cell.col + 1 }, cellStart);
  if (cell.row + 1 < tableRowCount(block)) return openCell(main, { ...cell, row: cell.row + 1, col: 0 }, cellStart);
  if (!addRow) {
    leaveTableVertically(main, block, true);
    return true;
  }
  appendTableRow(main, block);
  return openCell(main, { ...cell, row: cell.row + 1, col: 0 }, cellStart);
}

// Shift-Tab: 左のセルへ動く。行の最初のセルなら前の行の最後のセルへ動く
function moveToPreviousCell(main, leaveAtStart) {
  const cell = main.state.field(activeTableCellField);
  const block = findTableAt(main.state, cell.tablePos);
  if (cell.col > 0) return openCell(main, { ...cell, col: cell.col - 1 }, cellEnd);
  if (cell.row > 0) return openCell(main, { ...cell, row: cell.row - 1, col: tableColumnCount(main.state.doc, block) - 1 }, cellEnd);
  if (leaveAtStart) leaveTableVertically(main, block, false);
  return true;
}

// 上下のセルへ動く。表の外へ出るときは、表の前後の行へ動く。addRow なら、表の最後の行の下に行を足す
function moveToRow(main, forward, addRow) {
  const cell = main.state.field(activeTableCellField);
  const block = findTableAt(main.state, cell.tablePos);
  const row = cell.row + (forward ? 1 : -1);
  if (row >= 0 && row < tableRowCount(block)) return openCell(main, { ...cell, row }, cellEnd);
  if (!addRow) {
    leaveTableVertically(main, block, forward);
    return true;
  }
  appendTableRow(main, block);
  return openCell(main, { ...cell, row }, cellEnd);
}

// カーソルが、セルの中の 1 行目（forward なら最後の行）にあるか。セルの文字が折り返して何行かになっているときに使う
function isOnEdgeLine(sub, forward) {
  const head = sub.coordsAtPos(sub.state.selection.main.head);
  const edge = sub.coordsAtPos(forward ? sub.state.doc.length : 0);
  return !head || !edge || Math.abs(head.top - edge.top) < 2;
}

function isAtCellEdge(sub, forward) {
  const range = sub.state.selection.main;
  return range.empty && range.head === (forward ? sub.state.doc.length : 0);
}

// Escape: セルの編集をやめて、表全体の Markdown を見せる。列を足すときなど、表の形を変えるときに使う
function showTableMarkdown(main) {
  main.focus();
  main.dispatch({ effects: setActiveTableCell.of(null) });
  return true;
}

// 元に戻す・やり直す。セルのエディタには履歴を持たせず、Markdown のエディタの履歴を使う
function runMainHistory(main, redo) {
  const editor = main.state.field(obsidian.editorInfoField, false)?.editor;
  if (!editor) return false;
  if (redo) editor.redo();
  else editor.undo();
  return true;
}

function cellKeymap(main) {
  return [
    { key: "Tab", run: () => moveToNextCell(main, true) },
    { key: "Shift-Tab", run: () => moveToPreviousCell(main, false) },
    { key: "Enter", run: () => moveToRow(main, true, true) },
    { key: "ArrowDown", run: (sub) => isOnEdgeLine(sub, true) && moveToRow(main, true, false) },
    { key: "ArrowUp", run: (sub) => isOnEdgeLine(sub, false) && moveToRow(main, false, false) },
    { key: "ArrowRight", run: (sub) => isAtCellEdge(sub, true) && moveToNextCell(main, false) },
    { key: "ArrowLeft", run: (sub) => isAtCellEdge(sub, false) && moveToPreviousCell(main, true) },
    { key: "Escape", run: () => showTableMarkdown(main) },
    { key: "Mod-z", run: () => runMainHistory(main, false) },
    { key: "Mod-Shift-z", run: () => runMainHistory(main, true) },
    { key: "Mod-y", run: () => runMainHistory(main, true) },
  ];
}

// セルの中に改行は書けないので空白に変える。"|" はセルの区切りにならないように "\|" に変える
const cellInputFilter = EditorState.transactionFilter.of((tr) => {
  if (!tr.docChanged || tr.annotation(fromMainEditor)) return tr;
  let fixed = false;
  const changes = [];
  tr.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
    const text = inserted.toString();
    const insert = text.replace(/\r?\n/g, " ").replace(/(?<!\\)\|/g, "\\|");
    if (insert !== text) fixed = true;
    changes.push({ from: fromA, to: toA, insert });
  });
  if (!fixed) return tr;
  const changeSet = tr.startState.changes(changes);
  return {
    changes: changeSet,
    selection: tr.startState.selection.map(changeSet, 1),
    userEvent: tr.annotation(Transaction.userEvent),
  };
});

// セルのエディタで打った文字と動かしたカーソルを、Markdown のエディタに書き込む
function syncCellToMain(main, update) {
  if (update.transactions.some((tr) => tr.annotation(fromMainEditor))) return;
  if (!update.docChanged && !update.selectionSet) return;
  const range = activeCellRange(main.state);
  if (!range) return;
  const changes = [];
  update.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
    changes.push({ from: range.from + fromA, to: range.from + toA, insert: inserted.toString() });
  });
  const { anchor, head } = update.state.selection.main;
  // カーソルを動かしただけのときは、操作の種類を伝えない。CodeMirror は "select.pointer"（マウスでの選択）を受け取ると、
  // フォーカスのないエディタでもカーソルを画面に置き直すので、セルのエディタからフォーカスが外れてしまう
  const userEvent = update.docChanged && update.transactions.map((tr) => tr.annotation(Transaction.userEvent)).find(Boolean);
  main.dispatch({
    changes,
    selection: { anchor: range.from + anchor, head: range.from + head },
    annotations: [fromCellEditor.of(true), ...(userEvent ? [Transaction.userEvent.of(userEvent)] : [])],
  });
}

// 元に戻す、Obsidian のコマンド（太字にする、など）で Markdown のセルの部分が変わったら、セルのエディタにも反映する
function syncMainToCell(update) {
  const sub = cellEditors.get(update.view);
  if (!sub || update.transactions.every((tr) => tr.annotation(fromCellEditor))) return;
  if (!update.docChanged && !update.selectionSet) return;
  const range = activeCellRange(update.state);
  if (!range) return;
  const text = update.state.sliceDoc(range.from, range.to);
  const spec = { annotations: fromMainEditor.of(true) };
  if (text !== sub.state.doc.toString()) spec.changes = { from: 0, to: sub.state.doc.length, insert: text };
  const { anchor, head } = update.state.selection.main;
  if (Math.min(anchor, head) >= range.from && Math.max(anchor, head) <= range.to) {
    spec.selection = { anchor: anchor - range.from, head: head - range.from };
  }
  if (spec.changes || spec.selection) sub.dispatch(spec);
}

// セルのエディタから、Markdown のエディタの外（別のペインやウィンドウなど）へフォーカスが移ったら、セルの編集を終える
function endCellEditingOnBlur(main, sub) {
  setTimeout(() => {
    if (cellEditors.get(main) !== sub || sub.hasFocus) return;
    if (main.contentDOM.contains(main.root.activeElement)) return;
    main.dispatch({ effects: setActiveTableCell.of(null) });
  });
}

function cellEditorExtensions(main) {
  return [
    EditorView.lineWrapping,
    cellInputFilter,
    Prec.highest(keymap.of(cellKeymap(main))),
    keymap.of(defaultKeymap),
    EditorView.updateListener.of((update) => syncCellToMain(main, update)),
    EditorView.domEventHandlers({ blur: (_event, sub) => endCellEditingOnBlur(main, sub) }),
  ];
}

function tableCellElement(contentEl, cell) {
  return contentEl.querySelector("table")?.rows[cell.row]?.cells[cell.col] ?? null;
}

// 表示用の見た目にした表の、編集するセルの中身をセルのエディタに置き換える
function mountCellEditor(main, blockEl, contentEl, cell) {
  const range = tableCellRange(main.state, cell);
  const cellEl = tableCellElement(contentEl, cell);
  if (!range || !cellEl) return;
  const text = main.state.sliceDoc(range.from, range.to);
  const { from, to, anchor, head } = main.state.selection.main;
  const selection =
    from >= range.from && to <= range.to
      ? { anchor: anchor - range.from, head: head - range.from }
      : { anchor: text.length };

  cellEl.empty();
  const wrapperEl = cellEl.createDiv({ cls: "table-cell-wrapper cm-callout-edit-cell" });
  const sub = new EditorView({
    state: EditorState.create({ doc: text, selection, extensions: cellEditorExtensions(main) }),
    parent: wrapperEl,
  });
  cellEditorsByBlock.set(blockEl, sub);
  cellEditors.set(main, sub);
  sub.focus();
  scrollTableToCell(main, contentEl, cellEl);
  keepClickedBlockAfterLayout(main);
}

// 表は作り直すたびに横のスクロールが左端に戻る。クリックしたセルなら元の位置に、キーで動いたセルなら見える位置に戻す
function scrollTableToCell(main, contentEl, cellEl) {
  const cell = cellEl.getBoundingClientRect();
  if (clickedBlock?.view === main && clickedBlock.cellX !== undefined) {
    contentEl.scrollLeft += cell.left - clickedBlock.cellX;
    return;
  }
  const visible = contentEl.getBoundingClientRect();
  if (cell.right > visible.right) contentEl.scrollLeft += Math.min(cell.right - visible.right, cell.left - visible.left);
}

function unmountCellEditor(main, blockEl) {
  const sub = cellEditorsByBlock.get(blockEl);
  if (!sub) return;
  const hadFocus = sub.hasFocus;
  if (cellEditors.get(main) === sub) cellEditors.delete(main);
  sub.destroy();
  // セルのエディタにフォーカスがあったまま消すと、フォーカスがどこにもなくなって、
  // Obsidian が callout を表示用の見た目に戻してしまう。update の途中なので、終わってからフォーカスを戻す
  if (hadFocus) queueMicrotask(() => {
    if (!cellEditors.has(main)) main.focus();
  });
}

class TableCellWidget extends RenderedBlockWidget {
  constructor(markdown, otherCellsMarkdown, callout, isLast, app, sourcePath, cell) {
    super(markdown, callout, isLast, app, sourcePath);
    this.otherCellsMarkdown = otherCellsMarkdown;
    this.cell = cell;
  }

  // セルのエディタで文字を打つたびに表を作り直すと、セルのエディタが消えてしまう。
  // 編集しているセル以外が同じなら、作り直さない
  eq(other) {
    return (
      other.otherCellsMarkdown === this.otherCellsMarkdown &&
      other.cell.row === this.cell.row &&
      other.cell.col === this.cell.col &&
      other.type === this.type &&
      other.metadata === this.metadata &&
      other.isLast === this.isLast &&
      other.sourcePath === this.sourcePath
    );
  }

  toDOM(view) {
    this.view = view;
    return super.toDOM(view);
  }

  onRendered(view, blockEl, contentEl) {
    mountCellEditor(view, blockEl, contentEl, this.cell);
  }

  destroy(blockEl) {
    super.destroy(blockEl);
    unmountCellEditor(this.view, blockEl);
  }
}

// 編集しているセルの中身を空にした表の Markdown。TableCellWidget の eq で使う
function otherCellsMarkdown(state, block, cell) {
  const lines = [];
  for (let n = block.first; n <= block.last; n++) lines.push(lineContent(state.doc.line(n)));
  const index = tableRowLine(block, cell.row) - block.first;
  const range = splitTableRow(lines[index])[cell.col];
  if (range) lines[index] = lines[index].slice(0, range.from) + lines[index].slice(range.to);
  return lines.join("\n");
}

function tableCellDecoration(state, callout, block, cell) {
  const info = state.field(obsidian.editorInfoField, false);
  const widget = new TableCellWidget(
    renderedBlockMarkdown(state.doc, block),
    otherCellsMarkdown(state, block, cell),
    callout,
    block.last === callout.last,
    info?.app ?? window.app,
    info?.file?.path ?? "",
    cell
  );
  return Decoration.replace({ widget, block: true });
}

// Obsidian は、エディタの hasFocus が false になると callout を表示用の見た目に戻す。
// セルのエディタにフォーカスがあるときも callout の Markdown を見せ続けるために、そのときも true を返すようにする
function overrideHasFocus(view) {
  let proto = Object.getPrototypeOf(view);
  let descriptor;
  while (proto && !(descriptor = Object.getOwnPropertyDescriptor(proto, "hasFocus"))) proto = Object.getPrototypeOf(proto);
  if (!descriptor?.get) return;
  Object.defineProperty(view, "hasFocus", {
    configurable: true,
    get: () => descriptor.get.call(view) || Boolean(cellEditors.get(view)?.hasFocus),
  });
}

const cellEditorBridgePlugin = ViewPlugin.fromClass(
  class {
    constructor(view) {
      this.view = view;
      overrideHasFocus(view);
    }

    update(update) {
      syncMainToCell(update);
    }

    destroy() {
      delete this.view.hasFocus;
    }
  }
);

// --- 1 行ずつの見た目 ---
// Obsidian は引用の行の中のリスト、チェックボックス、見出し、区切り線、数式を表示用の見た目にしないので、ここで変える。

const hidden = Decoration.replace({});
const bulletListMark = Decoration.mark({ class: "cm-formatting cm-formatting-list cm-formatting-list-ul" });
const bulletMark = Decoration.mark({ class: "list-bullet" });
const orderedListMark = Decoration.mark({ class: "cm-formatting cm-formatting-list cm-formatting-list-ol" });

class CheckboxWidget extends WidgetType {
  constructor(status) {
    super();
    this.status = status;
  }

  eq(other) {
    return other.status === this.status;
  }

  toDOM(view) {
    const label = view.contentDOM.ownerDocument.createElement("label");
    label.className = "task-list-label";
    label.contentEditable = "false";
    const checkbox = label.createEl("input", { cls: "task-list-item-checkbox", type: "checkbox" });
    checkbox.checked = this.status !== " ";
    checkbox.setAttribute("data-task", this.status);
    // クリックでカーソルを動かさない
    checkbox.addEventListener("mousedown", (event) => event.preventDefault());
    checkbox.addEventListener("click", (event) => {
      event.preventDefault();
      toggleTask(view, label);
    });
    return label;
  }

  ignoreEvent() {
    return true;
  }
}

// チェックボックスの "[ ]" と "[x]" を切り替える
function toggleTask(view, checkboxEl) {
  const statusPos = view.posAtDOM(checkboxEl) + 1;
  const status = view.state.sliceDoc(statusPos, statusPos + 1);
  view.dispatch({ changes: { from: statusPos, to: statusPos + 1, insert: status === " " ? "x" : " " } });
}

class HorizontalRuleWidget extends WidgetType {
  eq() {
    return true;
  }

  toDOM(view) {
    const ruleEl = view.contentDOM.ownerDocument.createElement("span");
    ruleEl.className = "cm-callout-edit-hr";
    return ruleEl;
  }

  // クリックしたら CodeMirror にカーソルを置いてもらい、元の Markdown を見せる
  ignoreEvent() {
    return false;
  }
}

class MathWidget extends WidgetType {
  constructor(source, display) {
    super();
    this.source = source;
    this.display = display;
  }

  eq(other) {
    return other.source === this.source && other.display === this.display;
  }

  toDOM(view) {
    const mathEl = view.contentDOM.ownerDocument.createElement("span");
    mathEl.className = "math cm-callout-edit-math";
    mathEl.appendChild(obsidian.renderMath(this.source, this.display));
    obsidian.finishRenderMath();
    return mathEl;
  }

  // クリックしたら CodeMirror にカーソルを置いてもらい、元の Markdown を見せる
  ignoreEvent() {
    return false;
  }
}

// タイトル行の "[!note]" の代わりに見せるアイコン。タイトルが書かれていなければ、種類の名前も見せる
class CalloutIconWidget extends WidgetType {
  constructor(type, defaultTitle) {
    super();
    this.type = type;
    this.defaultTitle = defaultTitle;
  }

  eq(other) {
    return other.type === this.type && other.defaultTitle === this.defaultTitle;
  }

  toDOM(view) {
    const doc = view.contentDOM.ownerDocument;
    const markerEl = doc.createElement("span");
    markerEl.className = "cm-callout-edit-icon";
    const iconEl = markerEl.createSpan({ cls: "callout-icon" });
    obsidian.setIcon(iconEl, calloutIconName(doc, this.type));
    if (this.defaultTitle) markerEl.createSpan({ text: this.defaultTitle });
    return markerEl;
  }

  // クリックしたら CodeMirror にカーソルを置いてもらい、元の Markdown を見せる
  ignoreEvent() {
    return false;
  }
}

// 種類ごとのアイコン名は、Obsidian 本体や CSS スニペットが --callout-icon に書いているので、それを読む
function calloutIconName(doc, type) {
  const probe = doc.body.createDiv({ cls: "callout", attr: { "data-callout": type } });
  const name = getComputedStyle(probe).getPropertyValue("--callout-icon").trim();
  probe.remove();
  return name || "lucide-pencil";
}

// タイトルが書かれていない callout に Obsidian が付けるタイトル。例: "note" → "Note"
function defaultCalloutTitle(type) {
  return type.charAt(0).toUpperCase() + type.slice(1);
}

// タイトルを消す callout で、カーソルがタイトル行にないか
function hidesTitleLine(state, callout) {
  if (!NO_TITLE_METADATA.includes(callout.metadata)) return false;
  const line = state.doc.line(callout.first);
  return !selectionTouches(state, line.from, line.to);
}

// タイトル行の見た目を作る。カーソルがタイトル行にあるときは、"[!note]" をそのまま見せる
function titleLineDecorations(state, callout, line, ranges) {
  const prefixEnd = line.from + quotePrefixLength(line.text);
  if (selectionTouches(state, line.from, line.to)) return {};

  if (hidesTitleLine(state, callout)) {
    if (line.to > prefixEnd) ranges.push(hidden.range(prefixEnd, line.to));
    return { classes: ["cm-callout-edit-title-hidden"] };
  }

  const markerEnd = line.from + callout.titleStart;
  const defaultTitle = line.text.slice(callout.titleStart).trim() ? "" : defaultCalloutTitle(callout.type);
  ranges.push(Decoration.replace({ widget: new CalloutIconWidget(callout.type, defaultTitle) }).range(prefixEnd, markerEnd));
  return {};
}

// 本文の 1 行の見た目を作る。行に付けるクラスと、折り返した 2 行目以降を下げる幅も返す
function bodyLineDecorations(state, line, ranges) {
  const prefixEnd = line.from + quotePrefixLength(line.text);
  const content = lineContent(line);
  const cursorOnLine = selectionTouches(state, line.from, line.to);
  addInlineMathDecorations(state, line, ranges);

  const heading = content.match(HEADING_RE);
  if (heading) {
    if (!cursorOnLine) ranges.push(hidden.range(prefixEnd, prefixEnd + heading[0].length));
    return { classes: ["HyperMD-header", `HyperMD-header-${heading[1].length}`] };
  }

  if (HR_RE.test(content)) {
    if (!cursorOnLine) ranges.push(Decoration.replace({ widget: new HorizontalRuleWidget() }).range(prefixEnd, line.to));
    return {};
  }

  const list = content.match(LIST_RE);
  if (!list) return { indent: `${indentColumns(state, content)}ch` };
  return listLineDecorations(state, list, content, prefixEnd, ranges);
}

// リストの行の見た目を作る。"- " は点に、"[ ]" はチェックボックスに変える
function listLineDecorations(state, list, content, prefixEnd, ranges) {
  const [marker, leading, symbol] = list;
  const markerFrom = prefixEnd + leading.length;
  const markerTo = prefixEnd + marker.length;
  const isBullet = /^[-*+]$/.test(symbol);
  const task = content.slice(marker.length).match(TASK_RE);

  // カーソルがリスト記号やチェックボックスの中にあるときは、元の Markdown を見せる
  if (task && !selectionInside(state, markerFrom, markerTo + task[0].length)) {
    ranges.push((isBullet ? hidden : orderedListMark).range(markerFrom, markerTo));
    ranges.push(Decoration.replace({ widget: new CheckboxWidget(task[1]) }).range(markerTo, markerTo + task[0].length));
    const markerWidth = isBullet ? "" : ` + ${marker.length - leading.length}ch`;
    return {
      classes: ["HyperMD-task-line"],
      attributes: { "data-task": task[1] },
      indent: `calc(${indentColumns(state, leading)}ch${markerWidth} + var(--checkbox-size) + 0.25em + 1ch)`,
    };
  }

  if (isBullet) {
    ranges.push(bulletListMark.range(markerFrom, markerTo));
    ranges.push(bulletMark.range(markerFrom, markerFrom + 1));
  } else {
    ranges.push(orderedListMark.range(markerFrom, markerTo));
  }
  const taskWidth = task ? task[0].length + 1 : 0;
  return { indent: `${indentColumns(state, content.match(INDENT_RE)[0]) + taskWidth}ch` };
}

// 選択範囲が from から to までの内側にかかっているか（端に触れているだけならかかっていないとみなす）
function selectionInside(state, from, to) {
  return state.selection.ranges.some((range) => range.from < to && range.to > from);
}

// 本文の先頭にある字下げとリスト記号の文字数。タブはタブ幅の分の空白として数える
function indentColumns(state, text) {
  const indent = text.match(INDENT_RE)[0];
  return indent.replace(/\t/g, " ".repeat(state.tabSize)).length;
}

// 行の中の "$...$" を、カーソルがかかっていなければ表示用の見た目にする
function addInlineMathDecorations(state, line, ranges) {
  let begin = null;
  syntaxTree(state).iterate({
    from: line.from,
    to: line.to,
    enter: (node) => {
      if (node.name.includes("formatting-math-begin")) {
        begin = { from: node.from, contentFrom: node.to };
        return;
      }
      if (!node.name.includes("formatting-math-end") || !begin) return;
      const from = begin.from;
      const to = node.to;
      const display = begin.contentFrom - from === 2;
      const source = state.sliceDoc(begin.contentFrom, node.from);
      begin = null;
      if (from < line.from || to > line.to || selectionTouches(state, from, to)) return;
      ranges.push(Decoration.replace({ widget: new MathWidget(source, display) }).range(from, to));
    },
  });
}

// --- 編集中の callout の見た目 ---

// callout の 1 行に付ける見た目。"callout" クラスと data-callout を付けると、
// Obsidian 本体や CSS スニペットが種類ごとに決めている色（--callout-color など）がこの行でも使える
function calloutLineDecoration(callout, line, style) {
  const classes = ["callout", "cm-callout-edit", ...(style.classes ?? [])];
  if (line.number === callout.first) classes.push("cm-callout-edit-first", "cm-callout-edit-title");
  if (line.number === callout.last) classes.push("cm-callout-edit-last");
  const attributes = { "data-callout": callout.type, "data-callout-metadata": callout.metadata, ...style.attributes };
  if (style.indent) attributes.style = `--callout-edit-indent: ${style.indent}`;
  return Decoration.line({ class: classes.join(" "), attributes });
}

// 行に callout の見た目を付けて、行頭の "> " を隠す。
// 隠した "> " は atomic にも入れて、カーソルが中に入れないようにする
function addCalloutLine(callout, line, style, ranges, atomic) {
  const prefixEnd = line.from + quotePrefixLength(line.text);
  ranges.push(calloutLineDecoration(callout, line, style).range(line.from));
  ranges.push(hidden.range(line.from, prefixEnd));
  atomic.push(hidden.range(line.from, prefixEnd));
}

function addCalloutDecorations(state, callout, ranges, atomic) {
  const doc = state.doc;
  const blocks = findRenderedBlocks(doc, callout);
  for (let n = callout.first; n <= callout.last; n++) {
    const line = doc.line(n);
    const block = blocks.find((b) => b.first === n);
    if (block) {
      const to = doc.line(block.last).to;
      const cell = state.field(activeTableCellField, false);
      if (block.isTable && cell?.tablePos === line.from) {
        ranges.push(tableCellDecoration(state, callout, block, cell).range(line.from, to));
      } else if (selectionTouches(state, line.from, to)) {
        for (let m = block.first; m <= block.last; m++) addCalloutLine(callout, doc.line(m), {}, ranges, atomic);
      } else {
        ranges.push(renderedBlockDecoration(state, callout, block).range(line.from, to));
      }
      n = block.last;
      continue;
    }
    const style = n === callout.first ? titleLineDecorations(state, callout, line, ranges) : bodyLineDecorations(state, line, ranges);
    addCalloutLine(callout, line, style, ranges, atomic);
  }
}

// マウスのボタンを押しているあいだ、編集中の見た目を残す callout を返す
function findHeldCallouts(value, tr) {
  if (!isLivePreview(tr.state) || !isMousePressed(tr.state)) return [];
  return value.callouts
    .map((callout) => {
      const pos = tr.changes.mapPos(tr.startState.doc.line(callout.first).from);
      return findCallout(tr.state, tr.state.doc.lineAt(pos).number);
    })
    .filter(Boolean);
}

function buildEditingCallouts(state, heldCallouts = []) {
  const editing = findEditingCallouts(state);
  const held = heldCallouts.filter((callout) => !editing.some((c) => c.first === callout.first));
  const callouts = [...editing, ...held].sort((a, b) => a.first - b.first);
  const ranges = [];
  const atomic = [];
  for (const callout of callouts) addCalloutDecorations(state, callout, ranges, atomic);
  const hiddenLineNumbers = callouts
    .filter((callout) => hidesTitleLine(state, callout))
    .map((callout) => hiddenLineNumberMarker.range(state.doc.line(callout.first).from));
  return {
    callouts,
    hasHeldCallouts: held.length > 0,
    decorations: Decoration.set(ranges, true),
    atomic: Decoration.set(atomic, true),
    hiddenLineNumbers: RangeSet.of(hiddenLineNumbers, true),
  };
}

// 行番号を隠す行に付ける印
const hiddenLineNumberMarker = new (class extends GutterMarker {
  elementClass = "cm-callout-edit-hidden-line-number";
})();

// 複数行をまとめて置き換える見た目は ViewPlugin からは付けられないので、StateField で作る
const editingCalloutsField = StateField.define({
  create: (state) => buildEditingCallouts(state),
  update(value, tr) {
    const focusChanged = tr.effects.some((effect) => effect.is(setEditorFocus));
    const livePreviewChanged = isLivePreview(tr.startState) !== isLivePreview(tr.state);
    const cellChanged = tr.startState.field(activeTableCellField, false) !== tr.state.field(activeTableCellField, false);
    // Obsidian は、ボタンを離した後の最初の更新で callout を表示用の見た目に戻すので、同じ更新で編集中の見た目を外す
    const heldEnded = value.hasHeldCallouts && !isMousePressed(tr.state);
    if (!tr.docChanged && !tr.selection && !focusChanged && !livePreviewChanged && !cellChanged && !heldEnded) return value;
    return buildEditingCallouts(tr.state, findHeldCallouts(value, tr));
  },
  provide: (field) => [
    EditorView.decorations.from(field, (value) => value.decorations),
    EditorView.atomicRanges.of((view) => view.state.field(field).atomic),
    gutterLineClass.from(field, (value) => value.hiddenLineNumbers),
  ],
});

function isEditingCallout(state, callout) {
  return state.field(editingCalloutsField, false)?.callouts.some((c) => c.first === callout.first) ?? false;
}

// クリックや Home キーで、隠してある "> " の前にカーソルが来ることがある。
// そこで文字を打つと ">" の前に文字が入って callout が壊れるので、カーソルを "> " の後ろへ動かす。
const keepCursorAfterPrefix = EditorState.transactionFilter.of((tr) => {
  if (!tr.selection || tr.docChanged) return tr;
  const state = tr.startState;
  if (!isLivePreview(state)) return tr;

  let moved = false;
  const ranges = tr.selection.ranges.map((range) => {
    if (!range.empty) return range;
    const line = state.doc.lineAt(range.head);
    const prefixEnd = line.from + quotePrefixLength(line.text);
    if (range.head >= prefixEnd) return range;
    if (!findCallout(state, line.number)) return range;
    moved = true;
    return EditorSelection.cursor(prefixEnd);
  });
  if (!moved) return tr;
  return [tr, { selection: EditorSelection.create(ranges, tr.selection.mainIndex), sequential: true }];
});

// カーソルが 1 つだけで、範囲選択をしていないときに、カーソルのある行と callout を返す
function cursorLineInCallout(state) {
  if (!isLivePreview(state)) return null;
  const selection = state.selection;
  if (selection.ranges.length !== 1 || !selection.main.empty) return null;
  const line = state.doc.lineAt(selection.main.head);
  const callout = findCallout(state, line.number);
  return callout ? { head: selection.main.head, line, callout } : null;
}

// 本文の行頭で Backspace: "> " だけが消えて callout が途中で切れるのを防ぎ、前の行とつなげる
function joinWithPreviousLine(view) {
  const found = cursorLineInCallout(view.state);
  if (!found) return false;
  const { head, line, callout } = found;
  if (line.number === callout.first) return false;
  if (head !== line.from + quotePrefixLength(line.text)) return false;

  const previousLine = view.state.doc.line(line.number - 1);
  view.dispatch({
    changes: { from: previousLine.to, to: head },
    scrollIntoView: true,
    userEvent: "delete.backward",
  });
  return true;
}

// 行末で Delete: 次の行の "> " ごと消して、次の行とつなげる
function joinWithNextLine(view) {
  const found = cursorLineInCallout(view.state);
  if (!found) return false;
  const { head, line, callout } = found;
  if (head !== line.to || line.number === callout.last) return false;

  const nextLine = view.state.doc.line(line.number + 1);
  view.dispatch({
    changes: { from: head, to: nextLine.from + quotePrefixLength(nextLine.text) },
    userEvent: "delete.forward",
  });
  return true;
}

// 上下の矢印キー: 表示用の見た目に変えた部分を飛び越さずに、その部分の行へ入って元の Markdown を見せる。表ならセルを開く
function moveIntoRenderedBlock(view, forward) {
  const state = view.state;
  const range = state.selection.main;
  if (state.selection.ranges.length !== 1 || !range.empty) return false;
  const doc = state.doc;
  const lineNumber = doc.lineAt(range.head).number;
  const callout = state.field(editingCalloutsField).callouts.find((c) => c.first <= lineNumber && lineNumber <= c.last);
  if (!callout) return false;

  // 折り返した行の途中なら、まず同じ行の中で動かす
  const movedLine = doc.lineAt(view.moveVertically(range, forward).head).number;
  if (movedLine === lineNumber) return false;
  const block = findRenderedBlocks(doc, callout).find((b) =>
    forward ? b.first > lineNumber && b.first <= movedLine : b.last < lineNumber && b.last >= movedLine
  );
  if (!block) return false;

  if (block.isTable) {
    const cell = { tablePos: doc.line(block.first).from, row: forward ? 0 : tableRowCount(block) - 1, col: 0 };
    return openCell(view, cell, forward ? cellStart : cellEnd);
  }
  const target = doc.line(forward ? block.first : block.last);
  const anchor = forward ? target.from + quotePrefixLength(target.text) : target.to;
  view.dispatch({ selection: { anchor }, scrollIntoView: true, userEvent: "select" });
  return true;
}

// --- クリックした場所にカーソルを置く ---
// Obsidian は、表示用の callout をクリックすると callout 全体を選択する。
// その代わりに、クリックした文字が Markdown のどこにあるかを探して、そこにカーソルを置く。

// ここをクリックしたときは Obsidian の元の動作（リンクを開く、折りたたむ、など）に任せる
const INTERACTIVE_SELECTOR = [
  "a",
  "button",
  "input",
  "textarea",
  "select",
  "audio",
  "video",
  ".callout-fold",
  ".is-collapsible > .callout-title",
  ".embed-actions",
  ".interactive-child",
  ".internal-embed",
  ".copy-code-button",
].join(", ");

// 編集中の callout の、表示用の見た目に変えた部分でクリックしたときに元の動作に任せる場所。
// 埋め込みは、クリックしたら元の Markdown を見せたいので含めない
const RENDERED_BLOCK_INTERACTIVE_SELECTOR = [
  "a",
  "button",
  "input",
  "textarea",
  "select",
  "audio",
  "video",
  ".callout-fold",
  ".is-collapsible > .callout-title",
  ".embed-actions",
  ".copy-code-button",
].join(", ");

// クリックした位置の前後 8 文字。文字のまとまり全体が Markdown に見つからないときに使う
const NEARBY_CHARS = 8;

function countOccurrences(haystack, needle) {
  let count = 0;
  for (let i = haystack.indexOf(needle); i >= 0; i = haystack.indexOf(needle, i + 1)) count++;
  return count;
}

// クリックした位置を含む、改行や装飾で区切られていない文字のまとまりを返す。
// offset は、まとまりの先頭からクリックした位置までの文字数
function clickedSegment(caret) {
  const node = caret.startContainer;
  if (node.nodeType !== Node.TEXT_NODE) return null;
  const text = node.textContent;
  const start = text.lastIndexOf("\n", caret.startOffset - 1) + 1;
  let end = text.indexOf("\n", caret.startOffset);
  if (end < 0) end = text.length;
  if (!text.slice(start, end).trim()) return null;
  return { node, start, text: text.slice(start, end), offset: caret.startOffset - start };
}

function segmentAtPoint(el, event) {
  const caret = el.ownerDocument.caretRangeFromPoint(event.clientX, event.clientY);
  return caret ? clickedSegment(caret) : null;
}

// クリックした文字が、lines の範囲の行のどこにあるかを探す。見つからなければ null
function findInLines(doc, lines, contentEl, segment) {
  const nearbyStart = Math.max(0, segment.offset - NEARBY_CHARS);
  const attempts = [
    segment,
    {
      node: segment.node,
      start: segment.start + nearbyStart,
      text: segment.text.slice(nearbyStart, segment.offset + NEARBY_CHARS),
      offset: segment.offset - nearbyStart,
    },
  ];

  for (const attempt of attempts) {
    const candidates = findTextInLines(doc, lines, attempt.text);
    if (candidates.length > 0) return pickSameOrderCandidate(contentEl, attempt, candidates) + attempt.offset;
  }
  return null;
}

// lines の範囲の行の Markdown で text が出てくる位置を、すべて返す
function findTextInLines(doc, lines, text) {
  const positions = [];
  for (let n = lines.first; n <= lines.last; n++) {
    const line = doc.line(n);
    for (let i = line.text.indexOf(text, quotePrefixLength(line.text)); i >= 0; i = line.text.indexOf(text, i + 1)) {
      positions.push(line.from + i);
    }
  }
  return positions;
}

// 同じ文字が本文に何回も出てくるときは、表示上でクリックした場所より前に出てくる回数を数えて、
// Markdown でも同じ順番のものを選ぶ
function pickSameOrderCandidate(contentEl, attempt, candidates) {
  const before = contentEl.ownerDocument.createRange();
  before.setStart(contentEl, 0);
  before.setEnd(attempt.node, attempt.start);
  const rank = countOccurrences(before.toString(), attempt.text);
  return candidates[Math.min(rank, candidates.length - 1)];
}

function firstBodyPosition(doc, callout) {
  if (callout.last === callout.first) return doc.line(callout.first).to;
  const firstBodyLine = doc.line(callout.first + 1);
  return firstBodyLine.from + quotePrefixLength(firstBodyLine.text);
}

// クリックした場所の Markdown での位置を返す。
// 場所がわからないとき（余白をクリックした、数式をクリックした、など）は本文の先頭を返す
function findClickedPosition(view, callout, widgetEl, event) {
  const doc = view.state.doc;
  const titleLine = doc.line(callout.first);
  const segment = segmentAtPoint(widgetEl, event);

  // 入れ子の callout のタイトルと区別するため、一番外側のタイトルと本文だけを取る
  const titleEl = widgetEl.querySelector(".callout > .callout-title");
  const contentEl = widgetEl.querySelector(".callout > .callout-content");

  if (titleEl && titleEl.contains(event.target)) {
    const index = segment ? titleLine.text.indexOf(segment.text, callout.titleStart) : -1;
    return index >= 0 ? titleLine.from + index + segment.offset : titleLine.to;
  }

  if (segment && contentEl && contentEl.contains(segment.node)) {
    const pos = findInLines(doc, { first: callout.first + 1, last: callout.last }, contentEl, segment);
    if (pos !== null) return pos;
  }

  return firstBodyPosition(doc, callout);
}

// 最後にマウスを押した位置
let pressedPoint = null;

function rememberPressedPoint(event) {
  pressedPoint = { x: event.clientX, y: event.clientY };
}

function isDraggedFrom(point, event) {
  return Math.hypot(event.clientX - point.x, event.clientY - point.y) > DRAG_THRESHOLD_PX;
}

// callout の文字をドラッグで選んだ直後か。
// クリックのつもりでもマウスは少し動いて、1 文字だけ選ばれることがある。動いた距離が短ければドラッグとみなさない
function hasDraggedTextIn(el, event) {
  const selection = el.ownerDocument.getSelection();
  if (!selection || selection.isCollapsed) return false;
  if (!el.contains(selection.anchorNode) && !el.contains(selection.focusNode)) return false;
  return !pressedPoint || isDraggedFrom(pressedPoint, event);
}

function handleCalloutClick(event) {
  if (event.button !== 0 || event.detail > 1) return;
  if (event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return;
  const target = event.target;
  if (!target || typeof target.closest !== "function") return;
  const widgetEl = target.closest(".cm-embed-block.cm-callout");
  if (!widgetEl || target.closest(INTERACTIVE_SELECTOR)) return;

  const view = EditorView.findFromDOM(widgetEl);
  if (!view || !isLivePreview(view.state)) return;
  let callout;
  try {
    callout = findCallout(view.state, view.state.doc.lineAt(view.posAtDOM(widgetEl)).number);
  } catch (e) {
    return;
  }
  if (!callout) return;

  // コピーするために選んだ文字の選択を消さない
  const dragged = hasDraggedTextIn(widgetEl, event);
  if (dragged && !openDraggedCell(view, callout, widgetEl, event)) return;

  // Obsidian 側のクリック処理（callout 全体の選択）に届かないように止める
  event.preventDefault();
  event.stopPropagation();
  if (dragged) return;
  const cellEl = target.closest("td, th");
  const table = cellEl && tableOfRenderedCallout(view.state, callout, widgetEl, cellEl);
  if (table) {
    view.focus();
    openClickedCell(view, table, cellEl, event);
    return;
  }
  const pos = findClickedPosition(view, callout, widgetEl, event);
  rememberClickedChar(view, pos, event);
  view.focus();
  view.dispatch({ selection: { anchor: pos } });
}

// 編集中の callout の、表示用の見た目に変えた部分をクリックしたら、クリックした文字の位置にカーソルを置く
function handleRenderedBlockMouseDown(view, blockEl, contentEl, event) {
  // セルのエディタの中のクリックは、セルのエディタに任せる
  if (event.target.closest(".cm-editor") !== view.dom) return;
  if (event.target.closest(RENDERED_BLOCK_INTERACTIVE_SELECTOR)) {
    // エディタからフォーカスが外れると、Obsidian が callout ごと表示を作り直して、リンクやボタンへのクリックが届かなくなる
    event.preventDefault();
    return;
  }
  const lines = renderedBlockLines(view, blockEl);
  if (!lines) return;
  const cellEl = lines.isTable && event.target.closest("td, th");
  if (cellEl) {
    // 右クリックや修飾キー付きのクリックでも、ブラウザに任せるとセルのエディタからフォーカスが外れるので、同じようにセルを開く
    event.preventDefault();
    openClickedCell(view, lines, cellEl, event);
    if (event.button === 0) selectInCellWhileDragging(view, event);
    return;
  }
  // 横に長い表のスクロールバーを押したときは、フォーカスとカーソルを動かさずに、そのままスクロールさせる
  if (lines.isTable && event.target === contentEl && contentEl.scrollWidth > contentEl.clientWidth) {
    event.preventDefault();
    return;
  }
  if (event.button !== 0 || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return;

  const doc = view.state.doc;
  const segment = segmentAtPoint(contentEl, event);
  const pos = (segment && findInLines(doc, lines, contentEl, segment)) ?? doc.line(lines.first).to;
  // CodeMirror がフォーカスを外したり、範囲選択を始めたりしないように止める
  event.preventDefault();
  rememberClickedChar(view, pos, event);
  view.focus();
  view.dispatch({ selection: { anchor: pos }, userEvent: "select.pointer" });
}

function renderedBlockLines(view, blockEl) {
  let first;
  try {
    first = view.state.doc.lineAt(view.posAtDOM(blockEl)).number;
  } catch (e) {
    return null;
  }
  const callout = findCallout(view.state, first);
  return callout ? findRenderedBlocks(view.state.doc, callout).find((block) => block.first === first) : null;
}

// Obsidian が表示用の見た目にした callout の中の表が、Markdown のどの表かを返す。上から何番目の表かで対応させる
function tableOfRenderedCallout(state, callout, widgetEl, cellEl) {
  const calloutEl = widgetEl.querySelector(".callout");
  if (!calloutEl) return null;
  // 入れ子の callout や引用の中の表は数えない
  const tables = [...calloutEl.querySelectorAll("table")].filter(
    (table) => table.closest(".callout") === calloutEl && !table.closest("blockquote")
  );
  const index = tables.indexOf(cellEl.closest("table"));
  if (index < 0) return null;
  return findRenderedBlocks(state.doc, callout).filter((block) => block.isTable)[index] ?? null;
}

function cellOfElement(state, block, cellEl) {
  const rowEl = cellEl.parentElement;
  return {
    tablePos: state.doc.line(block.first).from,
    row: [...cellEl.closest("table").rows].indexOf(rowEl),
    col: [...rowEl.cells].indexOf(cellEl),
  };
}

// 表示用の見た目のセルの中の位置が、セルの Markdown（text）の何文字目かを返す。わからなければ null。
// "\|" やリンクのように表示と Markdown が違うところがあると、まとまり全体は見つからないので、前後の文字を減らしながら探す
function offsetInCell(cellEl, text, segment) {
  if (!segment) return null;
  for (const nearby of [Infinity, 8, 4, 2, 1]) {
    const start = Math.max(0, segment.offset - nearby);
    const part = segment.text.slice(start, segment.offset + nearby);
    if (!part.trim()) continue;
    const candidates = [];
    for (let i = text.indexOf(part); i >= 0; i = text.indexOf(part, i + 1)) candidates.push(i);
    if (candidates.length === 0) continue;
    const attempt = { node: segment.node, start: segment.start + start, text: part };
    return pickSameOrderCandidate(cellEl, attempt, candidates) + segment.offset - start;
  }
  return null;
}

// クリックしたセルを開いて、クリックした文字の位置にカーソルを置く
function openClickedCell(view, block, cellEl, event) {
  const sub = cellEditors.get(view);
  if (sub && cellEl.contains(sub.dom)) {
    // もう開いているセルの余白を押したときは、いちばん近い文字の位置にカーソルを動かす
    sub.focus();
    sub.dispatch({ selection: { anchor: sub.posAtCoords({ x: event.clientX, y: event.clientY }, false) } });
    return;
  }
  const cell = cellOfElement(view.state, block, cellEl);
  const segment = segmentAtPoint(cellEl, event);
  const pos = prepareCell(view, cell, (text) => offsetInCell(cellEl, text, segment) ?? text.length);
  if (pos === null) return;
  rememberClickedCell(view, pos, cellEl, event);
  activateCell(view, cell, pos);
}

// セルのエディタはマウスを押した後にできるので、そのままドラッグしても CodeMirror の範囲選択は始まらない。
// 代わりに、マウスを離すまで、動かした位置に合わせてセルの中の文字を選ぶ
function selectInCellWhileDragging(view, downEvent) {
  const doc = view.dom.ownerDocument;
  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  let selecting = null;
  const select = (event) => {
    const sub = cellEditors.get(view);
    if (!sub || (!selecting && !isDraggedFrom({ x: downEvent.clientX, y: downEvent.clientY }, event))) return;
    if (selecting && selecting.sub !== sub) return;
    selecting ??= { sub, anchor: sub.state.selection.main.anchor };
    const head = sub.posAtCoords({ x: event.clientX, y: event.clientY }, false);
    sub.dispatch({ selection: { anchor: selecting.anchor, head } });
  };
  doc.addEventListener("mousemove", (event) => (event.buttons & 1 ? select(event) : listeners.abort()), options);
  doc.addEventListener(
    "mouseup",
    (event) => {
      select(event);
      listeners.abort();
    },
    options
  );
}

// 表示用の callout の 1 つのセルの中でドラッグして文字を選んだら、同じ文字を選んだ状態でセルを開く。
// 何個かのセルにまたがる選択は、コピーに使えるようにそのまま残す
function openDraggedCell(view, callout, widgetEl, event) {
  const selection = widgetEl.ownerDocument.getSelection();
  const cellEl = selection.anchorNode.parentElement?.closest("td, th");
  if (!cellEl || !cellEl.contains(selection.focusNode)) return false;
  const block = tableOfRenderedCallout(view.state, callout, widgetEl, cellEl);
  if (!block) return false;
  const cell = cellOfElement(view.state, block, cellEl);
  const range = tableCellRange(view.state, cell);
  if (!range) return false;
  const text = view.state.sliceDoc(range.from, range.to);
  const offsetOf = (node, offset) =>
    offsetInCell(cellEl, text, clickedSegment({ startContainer: node, startOffset: offset }));
  const anchor = offsetOf(selection.anchorNode, selection.anchorOffset);
  const head = offsetOf(selection.focusNode, selection.focusOffset);
  if (anchor === null || head === null) return false;
  view.focus();
  rememberClickedCell(view, range.from + head, cellEl, event);
  activateCell(view, cell, range.from + anchor, range.from + head);
  return true;
}

// 表示用の見た目に変えた部分のリンクを開く。エディタの中に置いた表示には、Obsidian がリンクを開く処理を付けないため
function handleRenderedBlockLinkClick(app, sourcePath, event) {
  const link = event.target.closest("a");
  if (!link) return;
  event.preventDefault();
  if (link.classList.contains("internal-link")) {
    app.workspace.openLinkText(link.getAttribute("data-href") ?? link.getAttribute("href"), sourcePath, obsidian.Keymap.isModEvent(event));
  } else if (link.href) {
    window.open(link.href);
  }
}

// --- クリックした行を画面の同じ高さに残す ---
// callout の表示が切り替わると高さが変わり、CodeMirror は画面の一番上の行に合わせて画面を動かす。
// その行が callout の中だと、callout の先頭まで画面が飛ぶので、代わりにクリックした行が動かないようにする。

// クリックしてからこの時間のうちに起きた高さの変化だけを打ち消す
const KEEP_CLICKED_BLOCK_MS = 500;

// ここをクリックしたときは、クリックした行を残さない。ページ内リンクや脚注で見出しへ飛ぶスクロールを打ち消さないため
const LINK_SELECTOR = [
  "a",
  ".cm-hmd-internal-link",
  ".cm-link",
  ".cm-url",
  ".cm-footref",
].join(", ");

let clickedBlock = null;

function screenTopOf(view, pos) {
  return view.lineBlockAt(pos).top + view.documentTop;
}

// クリックした高さにある行を返す。表示用の見た目の callout の中なら、引用の行に切り替わっても残る callout の先頭の行を返す
function blockStartAtHeight(view, y) {
  const block = view.lineBlockAtHeight(y - view.documentTop);
  const callout = findCallout(view.state, view.state.doc.lineAt(block.from).number);
  if (!callout || isEditingCallout(view.state, callout)) return block.from;
  return view.state.doc.line(callout.first).from;
}

function rememberClickedBlock(view, event) {
  const pos = blockStartAtHeight(view, event.clientY);
  clickedBlock = {
    view,
    pos,
    top: screenTopOf(view, pos),
    until: Date.now() + KEEP_CLICKED_BLOCK_MS,
    x: event.clientX,
    y: event.clientY,
  };
}

// 表示用の見た目の文字をクリックして、その文字の Markdown での位置がわかったときは、行ではなくその文字をマウスの下に残す。
// 表示用の見た目と元の Markdown では行の高さが違うので、行の上端を合わせるより、クリックした文字がずれにくい
function rememberClickedChar(view, pos, event) {
  clickedBlock = {
    view,
    charPos: pos,
    y: event.clientY,
    until: Date.now() + KEEP_CLICKED_BLOCK_MS,
    x: event.clientX,
  };
}

// 表のセルをクリックしたときは、セルのエディタを、クリックしたセルと同じ高さに残す。
// セルのエディタができるまでは、表の Markdown の行が見えていることがあるので、そのあいだはクリックした文字を残す
function rememberClickedCell(view, pos, cellEl, event) {
  const rect = cellEl.getBoundingClientRect();
  clickedBlock = {
    view,
    charPos: pos,
    cellX: rect.left,
    cellY: (rect.top + rect.bottom) / 2,
    y: event.clientY,
    until: Date.now() + KEEP_CLICKED_BLOCK_MS,
    x: event.clientX,
  };
}

// 残したいものが、今は画面上で何 px ずれているかを返す。わからなければ 0
function clickedBlockOffset(view) {
  if (clickedBlock.cellY !== undefined) {
    const sub = cellEditors.get(view);
    if (sub) {
      const rect = sub.dom.closest("td, th").getBoundingClientRect();
      return (rect.top + rect.bottom) / 2 - clickedBlock.cellY;
    }
    // 表は表示用の見た目になっているが、セルのエディタはまだできていない
    if (view.state.field(activeTableCellField, false) && view.state.field(editingCalloutsField).callouts.length > 0) return 0;
  }
  if (clickedBlock.charPos === undefined) return screenTopOf(view, clickedBlock.pos) - clickedBlock.top;
  const coords = view.coordsAtPos(clickedBlock.charPos);
  return coords ? (coords.top + coords.bottom) / 2 - clickedBlock.y : 0;
}

function restoreClickedBlock(view) {
  if (!clickedBlock || clickedBlock.view !== view || Date.now() > clickedBlock.until) return;
  // クリックした直後に短いノートへ切り替わると、覚えた位置が新しいノートの中にない
  if ((clickedBlock.charPos ?? clickedBlock.pos) > view.state.doc.length) return forgetClickedBlock();
  const diff = clickedBlockOffset(view);
  if (Math.abs(diff) >= 1) view.scrollDOM.scrollTop += diff;
}

// CodeMirror は高さを測る処理の最後に、画面の一番上の行に合わせてスクロール位置を書き換える。
// それより後に直すため、測る処理の中から queueMicrotask で、測る処理が終わった直後に回す
const keepClickedBlockPlugin = ViewPlugin.fromClass(
  class {
    update(update) {
      if (!update.selectionSet && !update.heightChanged && !update.geometryChanged) return;
      keepClickedBlockAfterLayout(update.view);
    }
  }
);

function keepClickedBlockAfterLayout(view) {
  if (!clickedBlock || clickedBlock.view !== view) return;
  view.requestMeasure({
    key: "callout-live-edit-keep-clicked-block",
    read: () => null,
    write: () => queueMicrotask(() => restoreClickedBlock(view)),
  });
}

// --- 本文の横のクリック ---
// 本文の左右の余白や行番号をクリックすると、ふつうはエディタからフォーカスが外れるだけで、カーソルは元の場所に残る。
// 代わりに、クリックした高さの行にカーソルを置く。callout の横なら、callout の前後の行に置いて callout から出る。

function isOnScrollbar(view, event) {
  const rect = view.scrollDOM.getBoundingClientRect();
  return event.clientX >= rect.left + view.scrollDOM.clientWidth;
}

// 本文の外の、何も置かれていない場所か（タイトルやプロパティの欄、折りたたみの印などは含まない）
function isBesideText(view, target) {
  if (target === view.scrollDOM || target === view.dom) return true;
  if (target.classList.contains("cm-sizer") || target.classList.contains("cm-contentContainer")) return true;
  return Boolean(target.closest(".cm-gutters")) && !target.closest(".cm-foldGutter");
}

function isBesideContentHeight(view, y) {
  const rect = view.contentDOM.getBoundingClientRect();
  return y >= rect.top && y <= rect.bottom;
}

// callout の上半分の横なら callout の前の行の末尾、下半分の横なら callout の後ろの行の先頭を返す
function positionOutsideCallout(view, callout, y) {
  const doc = view.state.doc;
  const top = screenTopOf(view, doc.line(callout.first).from);
  const bottom = view.lineBlockAt(doc.line(callout.last).from).bottom + view.documentTop;
  const before = callout.first > 1 ? doc.line(callout.first - 1).to : null;
  const after = callout.last < doc.lines ? doc.line(callout.last + 1).from : null;
  if (y < (top + bottom) / 2) return before ?? after;
  return after ?? before;
}

function positionBesideText(view, event) {
  const rect = view.contentDOM.getBoundingClientRect();
  const x = Math.min(Math.max(event.clientX, rect.left + 1), rect.right - 1);
  const pos = view.posAtCoords({ x, y: event.clientY }, false);
  const callout = findCallout(view.state, view.state.doc.lineAt(pos).number);
  return callout ? positionOutsideCallout(view, callout, event.clientY) : pos;
}

function handleMouseDown(event) {
  if (event.button !== 0 || event.detail > 1) return;
  if (event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return;
  const target = event.target;
  if (!target || typeof target.closest !== "function") return;
  const editorEl = target.closest(".cm-editor");
  const view = editorEl && EditorView.findFromDOM(editorEl);
  if (!view || !isLivePreview(view.state) || isOnScrollbar(view, event)) return;
  if (!isBesideContentHeight(view, event.clientY)) return;
  if (target.closest(LINK_SELECTOR)) {
    forgetClickedBlock();
    return;
  }

  rememberClickedBlock(view, event);
  if (!isBesideText(view, target)) return;
  const pos = positionBesideText(view, event);
  if (pos === null) return;
  // フォーカスが本文の外の要素に移らないように止める
  event.preventDefault();
  view.focus();
  view.dispatch({ selection: { anchor: pos }, userEvent: "select.pointer" });
}

// キー入力、ドラッグ、ホイールでのスクロールが始まったら、クリックした行を残す処理をやめる。
// カーソルを画面に入れるスクロールや、ドラッグ中の自動スクロールを打ち消さないため
function forgetClickedBlock() {
  clickedBlock = null;
}

// ドラッグとみなす、マウスを押してから動かした距離
const DRAG_THRESHOLD_PX = 4;

function forgetClickedBlockOnDrag(event) {
  if (!clickedBlock || event.buttons === 0) return;
  if (isDraggedFrom(clickedBlock, event)) forgetClickedBlock();
}

function registerDocumentEvents(plugin, doc) {
  // Obsidian と CodeMirror の処理より先に受け取るために capture を使う
  plugin.registerDomEvent(doc, "click", handleCalloutClick, { capture: true });
  plugin.registerDomEvent(doc, "mousedown", rememberPressedPoint, { capture: true });
  plugin.registerDomEvent(doc, "mousedown", handleMouseDown, { capture: true });
  plugin.registerDomEvent(doc, "keydown", forgetClickedBlock, { capture: true });
  plugin.registerDomEvent(doc, "wheel", forgetClickedBlock, { capture: true, passive: true });
  plugin.registerDomEvent(doc, "mousemove", forgetClickedBlockOnDrag, { capture: true, passive: true });
}

class CalloutLiveEditPlugin extends obsidian.Plugin {
  async onload() {
    registerDocumentEvents(this, document);
    // 別ウィンドウで開いたノートにも同じ処理を付ける
    this.registerEvent(this.app.workspace.on("window-open", (_, win) => registerDocumentEvents(this, win.document)));
    // 数式を表示用の見た目にするときに使う MathJax を読み込んでおく
    obsidian.loadMathJax();

    this.registerEditorExtension([
      // editingCalloutsField が作るときに読むので、先に置く
      editorFocusField,
      syncEditorFocusPlugin,
      trackMousePressPlugin,
      activeTableCellField,
      editingCalloutsField,
      keepCursorInActiveCell,
      cellEditorBridgePlugin,
      keepClickedBlockPlugin,
      keepCursorAfterPrefix,
      Prec.high(
        keymap.of([
          { key: "Backspace", run: joinWithPreviousLine },
          { key: "Delete", run: joinWithNextLine },
        ])
      ),
      // Obsidian 本体の上下キーの処理より先に動かすため、一番高い優先度にする
      Prec.highest(
        keymap.of([
          { key: "ArrowDown", run: (view) => moveIntoRenderedBlock(view, true) },
          { key: "ArrowUp", run: (view) => moveIntoRenderedBlock(view, false) },
        ])
      ),
    ]);
  }
}

module.exports = CalloutLiveEditPlugin;
