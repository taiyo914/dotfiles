const obsidian = require("obsidian");
const { ViewPlugin } = require("@codemirror/view");
const { Compartment, Prec } = require("@codemirror/state");
const { language, StreamLanguage } = require("@codemirror/language");

const DEFAULT_SETTINGS = {
  readingView: true,
  livePreview: true,
};

// 開閉状態をどれだけ覚えておくか。編集中に無限に増えるのを防ぐための上限。
const OPEN_STATE_LIMIT = 300;

// ---------------------------------------------------------------------------
// ソースの解析
// ---------------------------------------------------------------------------

const QUOTE_PREFIX = /^(?: {0,3}> ?)+/;

function stripQuotePrefix(line) {
  return line.replace(QUOTE_PREFIX, "");
}

// ```xxx / ~~~xxx のコードブロックの開始行を判定する。リストの中の字下げと、「- ```js」のような書き方も許す。
function parseFenceOpen(line) {
  const m = /^\s*(?:(?:[-*+]|\d+[.)])\s+)*(`{3,}|~{3,})(.*)$/.exec(line);
  if (!m) return null;
  // ```a``` のように1行で閉じているものは、コードブロックではなくインラインコード
  if (m[1][0] === "`" && m[2].includes("`")) return null;
  return { char: m[1][0], len: m[1].length };
}

function isFenceClose(fence, line) {
  const m = /^\s*(`{3,}|~{3,})\s*$/.exec(line);
  return !!m && m[1][0] === fence.char && m[1].length >= fence.len;
}

// line を1行読み進める。line がコードブロックの一部かどうかと、次の行に渡すコードブロックの情報を返す。
function stepFence(fence, line) {
  const quoted = QUOTE_PREFIX.test(line);
  // 引用の中のコードブロックは、閉じていなくても引用が終わればそこで終わる
  const current = fence && fence.quoted && !quoted ? null : fence;
  if (current) {
    const closed = isFenceClose(current, current.quoted ? stripQuotePrefix(line) : line);
    return { inCode: true, fence: closed ? null : current };
  }
  const opened = parseFenceOpen(stripQuotePrefix(line));
  return { inCode: !!opened, fence: opened && { ...opened, quoted } };
}

// <details ...> だけの行を判定する。同じ行に <summary>...</summary> を続けた書き方も許す。
function matchOpen(line) {
  const m = /^\s*<details(\s[^>]*?)?>(.*)$/i.exec(line);
  if (!m) return null;
  const attrs = m[1] || "";
  const rest = m[2].trim();
  let summary = null;
  if (rest !== "") {
    const s = /^<summary(?:\s[^>]*)?>([\s\S]*)<\/summary>$/i.exec(rest);
    // <details> の後ろに <summary> 以外のものが続く行は、GitHubでの見え方と揃わないので対象外にする
    if (!s) return null;
    summary = s[1];
  }
  return { open: /(^|\s)open(\s|=|$)/.test(attrs), summary };
}

function matchSummary(line) {
  const m = /^\s*<summary(?:\s[^>]*)?>([\s\S]*)<\/summary>\s*$/i.exec(line);
  return m ? m[1] : null;
}

// 「本文</details>」のように、文章の後ろで閉じている行も含めて判定する。
// </details> より前の文章を返す。閉じる行でなければ null。
function matchClose(line) {
  const m = /^(.*)<\/details\s*>\s*$/i.exec(line);
  // <details> から </details> までが1行に収まっている行は対象外
  return m && depthChange(line) < 0 ? m[1] : null;
}

// line を読むと、<details> の入れ子が何段深くなるかを返す。`<details>` のようなインラインコードは数えない。
function depthChange(line) {
  const text = line.replace(/(`+)(?!`).*?[^`]\1(?!`)/g, "");
  const opened = text.match(/<details(\s[^>]*)?>/gi) || [];
  const closed = text.match(/<\/details\s*>/gi) || [];
  return opened.length - closed.length;
}

// i 行目が、字下げされてリストの項目の中に入っているかどうか。
function isInsideList(lines, i) {
  const indent = /^\s*/.exec(lines[i])[0].length;
  if (indent === 0) return false;
  for (let j = i - 1; j >= 0; j--) {
    if (lines[j].trim() === "") continue;
    const item = /^(\s*)(?:[-*+]|\d+[.)])\s/.exec(lines[j]);
    if (item && item[1].length < indent) return true;
    if (/^\S/.test(lines[j])) return false;
  }
  return false;
}

// openIdx 行の <details> に対応する </details> の行番号を返す。見つからなければ -1。
// コードブロックの中と入れ子の <details> は読み飛ばす。
function findClose(lines, openIdx, to) {
  let depth = 1;
  let fence = null;
  for (let j = openIdx + 1; j < to; j++) {
    const line = lines[j];
    const step = stepFence(fence, line);
    fence = step.fence;
    if (step.inCode) continue;
    depth += depthChange(line);
    if (depth <= 0) return matchClose(line) !== null ? j : -1;
  }
  return -1;
}

// lines の [from, to) を「素のMarkdown部分」と「details ブロック」に分解する。
// details ブロックの中身も同じ関数で分解するので、入れ子にも対応する。
function parseNodes(lines, from, to) {
  const nodes = [];
  let plainStart = from;
  let fence = null;
  let i = from;

  const flushPlain = (end) => {
    if (end > plainStart) nodes.push({ type: "plain", from: plainStart, to: end });
  };

  while (i < to) {
    const line = lines[i];
    const step = stepFence(fence, line);
    fence = step.fence;
    if (step.inCode) {
      i++;
      continue;
    }

    const open = matchOpen(line);
    // リストの中の details と、4文字以上の字下げで作るコードブロックは、Obsidian本来の表示に任せる
    if (open && !/^(?: {4}|\t)/.test(line) && !isInsideList(lines, i)) {
      const end = findClose(lines, i, to);
      // 閉じていない <details> は何もせず、Obsidian本来の表示に任せる
      if (end >= 0) {
        flushPlain(i);
        let bodyFrom = i + 1;
        let summary = open.summary;
        if (summary === null && bodyFrom < end) {
          const s = matchSummary(lines[bodyFrom]);
          if (s !== null) {
            summary = s;
            bodyFrom++;
          }
        }
        nodes.push({
          type: "details",
          from: i,
          to: end,
          open: open.open,
          summary,
          children: parseNodes(lines, bodyFrom, end),
          // 「本文</details>」と書いたときの「本文」
          lastText: matchClose(lines[end]).trim(),
        });
        i = end + 1;
        plainStart = i;
        continue;
      }
    }
    i++;
  }

  flushPlain(to);
  return nodes;
}

// 同じ本文を何度も解析しないよう、直近の結果を1件だけ覚えておく。
class BlockCache {
  constructor() {
    this.text = null;
    this.lines = null;
    this.blocks = null;
  }

  get(text) {
    if (this.text !== text) {
      const lines = text.split("\n");
      this.text = text;
      this.lines = lines;
      this.blocks = parseNodes(lines, 0, lines.length).filter((n) => n.type === "details");
    }
    return { lines: this.lines, blocks: this.blocks };
  }
}

// 折りたたみの開閉状態を、書かれているソースをキーにして覚えておく。
class OpenState {
  constructor() {
    this.map = new Map();
  }
  get(key) {
    return this.map.get(key);
  }
  set(key, value) {
    if (this.map.size > OPEN_STATE_LIMIT) this.map.clear();
    this.map.set(key, value);
  }
}

// ---------------------------------------------------------------------------
// 描画の共通部品
// ---------------------------------------------------------------------------

function rawTextOf(lines, from, to) {
  return lines.slice(from, to + 1).join("\n");
}

// 先頭が --- だとフロントマターと取り違えられるので、空行を1つ足して水平線として描かせる。
function guardFrontmatter(md) {
  return /^---+\s*$/.test(md.split("\n")[0]) ? "\n" + md : md;
}

// <summary> の中身を描画する。MarkdownRenderer が付ける <p> は外して1行に収める。
async function renderSummary(app, md, el, sourcePath, component) {
  const tmp = document.createElement("div");
  await obsidian.MarkdownRenderer.render(app, md, tmp, sourcePath, component);
  const only = tmp.children.length === 1 ? tmp.firstElementChild : null;
  const src = only && only.tagName === "P" ? only : tmp;
  while (src.firstChild) el.appendChild(src.firstChild);
}

// ---------------------------------------------------------------------------
// 閲覧モード：GitHubと同じ折りたたみとして描く
// ---------------------------------------------------------------------------

// el を含む閲覧モードのレンダラを探す。
function previewRendererFor(app, el) {
  for (const leaf of app.workspace.getLeavesOfType("markdown")) {
    const view = leaf.view;
    const renderer = view && view.previewMode ? view.previewMode.renderer : null;
    if (renderer && renderer.previewEl && renderer.previewEl.contains(el)) return renderer;
  }
  return null;
}

// 閲覧モードは各セクションの高さを覚えていて、それを元に表示範囲を決めている。
// 折りたたみを開くなどして高さが変わったら伝えないと、スクロールしたときに下が真っ白になる。
// Obsidian自身がリストの折りたたみでやっているのと同じ手順を使う。
function notifyHeightChanged(app, el) {
  try {
    const renderer = previewRendererFor(app, el);
    if (!renderer) return;
    const section = renderer.getSectionContainer ? renderer.getSectionContainer(el) : null;
    if (section && section.resetCompute) section.resetCompute();
    if (renderer.queueRender) renderer.queueRender();
  } catch (e) {
    console.error("[details-fold] 高さの再計算を頼めませんでした", e);
  }
}

// 画像やmermaidなど、描いたあとから読み込まれて高さが変わるものに追従する。
// 描いた直後に測った高さのままだと、読み込み後にずれて表示範囲の計算が狂う。
function watchHeight(app, el, component) {
  if (typeof ResizeObserver !== "function") return;
  if (el.detailsFoldWatched) return;
  el.detailsFoldWatched = true;

  let last = el.offsetHeight;
  const observer = new ResizeObserver(() => {
    const height = el.offsetHeight;
    // 表示範囲の外に出るとDOMから外されて0になる。高さが変わったわけではないので無視する
    if (height === 0 || height === last) return;
    last = height;
    notifyHeightChanged(app, el);
  });
  observer.observe(el);
  component.register(() => {
    observer.disconnect();
    el.detailsFoldWatched = false;
  });
}

async function renderNodes(app, lines, nodes, container, sourcePath, component, openState) {
  for (const node of nodes) {
    if (node.type === "plain") {
      const md = lines.slice(node.from, node.to).join("\n");
      if (md.trim() === "") continue;
      const wrap = container.createDiv({ cls: "details-fold-md" });
      await obsidian.MarkdownRenderer.render(app, guardFrontmatter(md), wrap, sourcePath, component);
      continue;
    }

    const details = container.createEl("details", { cls: "details-fold" });
    const raw = rawTextOf(lines, node.from, node.to);
    const saved = openState ? openState.get(raw) : undefined;
    if (saved !== undefined ? saved : node.open) details.setAttr("open", "");
    if (openState) {
      details.addEventListener("toggle", () => {
        openState.set(raw, details.open);
        notifyHeightChanged(app, details);
      });
    }
    if (node.summary !== null) {
      const summary = details.createEl("summary");
      await renderSummary(app, node.summary, summary, sourcePath, component);
    }
    const body = details.createDiv({ cls: "details-fold-body" });
    await renderNodes(app, lines, node.children, body, sourcePath, component, openState);
    if (node.lastText) {
      const wrap = body.createDiv({ cls: "details-fold-md" });
      await obsidian.MarkdownRenderer.render(app, node.lastText, wrap, sourcePath, component);
    }
  }
}

// lines の [range.from, range.to] 行目を、折りたたみ付きで host の中に描く。
async function renderIntoHost(plugin, host, lines, range, sourcePath, component) {
  const raw = rawTextOf(lines, range.from, range.to);
  if (host.detailsFoldRaw === raw) return;
  host.detailsFoldRaw = raw;
  host.empty();
  // 描いている途中で次の描き直しが始まっても中身が混ざらないよう、毎回新しい入れ物に描く
  const content = host.createDiv();
  const nodes = parseNodes(lines, range.from, range.to + 1);
  await renderNodes(plugin.app, lines, nodes, content, sourcePath, component, plugin.openState);
  notifyHeightChanged(plugin.app, host);
}

// 閲覧モードの1つのセクション（lineStart〜lineEnd 行目）を、どう描くかを決める。
//
// Obsidianは空行で HTML のセクションを区切るので、details の中身は別々のセクションに分かれる。
// <details> で始まるセクションが details 全体を描き、中身のセクションは隠す。
// </details> の次の行にすぐ <details> を書いたときや、<div> の中に書いたときは、
// セクションの途中から details が始まるので、そのセクションの残りの行も一緒に描く。
function planSection(lines, blocks, lineStart, lineEnd) {
  const outer = blocks.find((b) => b.from < lineStart && lineStart <= b.to);
  if (outer && lineEnd <= outer.to) return { hidden: true };

  const started = blocks.filter((b) => lineStart <= b.from && b.from <= lineEnd);
  if (started.length === 0) return null;
  // リストなど、HTML 以外のセクションの途中にある details は、Obsidian本来の表示に任せる
  if (!/^ {0,3}</.test(lines[lineStart])) return null;
  return {
    hidden: false,
    range: {
      from: outer ? outer.to + 1 : lineStart,
      to: Math.max(lineEnd, started[started.length - 1].to),
    },
  };
}

// セクションを「折りたたみを描く」「隠す」「何もしない」のどれにしたかを覚えておき、見た目に反映する。
function setSectionRole(el, plan) {
  el.detailsFoldRole = roleOf(plan);
  el.toggleClass("details-fold-host", el.detailsFoldRole === "host");
  el.toggleClass("details-fold-hidden", el.detailsFoldRole === "hidden");
}

function roleOf(plan) {
  if (!plan) return "none";
  return plan.hidden ? "hidden" : "host";
}

// 閲覧モードは、文章が変わっても、同じ内容のセクションを描き直さずに使い回す。
// <details> や </details> を足したり消したりすると、使い回されたセクションが
// 隠れたままになったり、折りたたみの外にも出たままになったりするので、ずれたものだけ描き直させる。
// まだ Obsidian が新しい文章を読み終えていなければ false を返す。
function refreshStaleSections(plugin, renderer) {
  if (renderer.lastText !== renderer.text) return false;
  const { lines, blocks } = plugin.cache.get(renderer.text);
  let stale = false;
  for (const section of renderer.sections) {
    const { el, start, end } = section;
    if (!section.rendered || !start || !end || el.detailsFoldRole === undefined) continue;
    const plan = planSection(lines, blocks, start.line, end.line);
    const isCurrent =
      roleOf(plan) === el.detailsFoldRole &&
      (el.detailsFoldRole !== "host" || el.detailsFoldRaw === rawTextOf(lines, plan.range.from, plan.range.to));
    if (isCurrent) continue;
    section.rendered = false;
    el.empty();
    stale = true;
  }
  if (stale) renderer.queueRender();
  return true;
}

// ---------------------------------------------------------------------------
// 編集画面の構文解析：HTML の範囲を、対応する </details> で必ず終わらせる
// ---------------------------------------------------------------------------
//
// Obsidianのエディタは、<details> から先を「開いたタグがすべて閉じるまで」HTMLとして読む。
// 中のコードも HTML として読むので、#<ActiveModel::ArraySerializer ...> や WHERE a < 1980 のような
// 文字をタグだと思い込み、</details> を書いても HTML の範囲が終わらない。
// その結果、ファイルの最後まで見出しやコードブロックが Markdown として表示されなくなる。
//
// そこで、details の中のコードはただの文字として読み飛ばし、HTML として読ませない。
// 文章の中に閉じていないタグが残っていても、</details> のところで必ず閉じる。

// HTML として読んでいる最中の、開いているタグの情報を返す。HTML の範囲の外なら null。
function htmlTagState(state) {
  return state.htmlState ? state.htmlState.htmlState : null;
}

function detailsContextOf(xml) {
  let context = xml.context;
  while (context && String(context.tagName).toLowerCase() !== "details") context = context.prev;
  return context;
}

// タグの途中ではないときの、HTML の読み取り状態を返す。
// 状態の中身は Obsidian の内部にある関数で、直接は取り出せないので、<details> を実際に読ませて手に入れる。
function readStateOutsideTag(parser) {
  const state = parser.startState(2);
  // CodeMirror 6 の StringStream には、Obsidian の Markdown の読み方が使う lookAhead がない
  const stream = new window.CodeMirror.StringStream("<details>", 4);
  while (!stream.eol()) {
    stream.start = stream.pos;
    parser.token(stream, state);
  }
  return state.htmlState;
}

// <details> より内側で開いたままのタグと、書きかけのタグをなかったことにする。
function dropStrayTagsInsideDetails(html, outsideTag) {
  const xml = html.htmlState;
  html.token = outsideTag.token;
  html.inTag = null;
  html.localMode = null;
  html.localState = null;
  xml.context = detailsContextOf(xml);
  xml.tokenize = outsideTag.htmlState.tokenize;
  xml.state = outsideTag.htmlState.state;
  xml.tagName = null;
  xml.tagStart = null;
}

// 行の中身の先頭にいるかどうか。引用の中なら、行頭の > をすべて読み終えたところを先頭とみなす。
function isAtContentStart(stream, state) {
  const before = stream.string.slice(0, stream.pos);
  const quoteMarks = (before.match(/>/g) || []).length;
  return quoteMarks <= state.quote && /^(?: {0,3}> ?)*$/.test(before);
}

// details の中の文章で、HTML のタグではない部分。
// インラインコード、\ でエスケープした文字、a < b のような不等号、ふつうの文字の順に並んでいる。
const TEXT_INSIDE_DETAILS = /^(?:(`+)(?!`).*?[^`]\1(?!`)|\\.|<(?![a-z/!?])|[^<&`\\]+|[`\\])/i;

// details の中のコードと文章を、ただの文字として読み進める。
// HTML のタグなど、Obsidian に読ませる部分なら、何も読まずに false を返す。
function readTextInsideDetails(stream, state, outsideTag) {
  const html = state.htmlState;
  const xml = html ? html.htmlState : null;
  if (!xml || !detailsContextOf(xml)) return false;

  if (isAtContentStart(stream, state)) {
    const step = stepFence(xml.detailsFoldFence, stream.string.slice(stream.pos));
    // Obsidian は状態を写すときに xml の項目をすべて写すので、ここに置けば次の行に引き継がれる
    xml.detailsFoldFence = step.fence;
    if (step.inCode) {
      stream.skipToEnd();
      return true;
    }
  }

  if (stream.match(/^<\/details\s*>/i, false)) {
    dropStrayTagsInsideDetails(html, outsideTag);
    return false;
  }

  const isInsideTag = html.localMode || xml.tokenize !== outsideTag.htmlState.tokenize || xml.tagName;
  return !isInsideTag && !!stream.match(TEXT_INSIDE_DETAILS);
}

// ---------------------------------------------------------------------------
// 編集画面の構文解析：引用の中の <details> でも、行頭の > を引用の記号として読む
// ---------------------------------------------------------------------------
//
// Obsidianのエディタは、HTML の範囲に入ると行頭の > も HTML の文字として読む。
// そのため > <details> から > </details> までの行が引用として扱われず、
// callout や引用の枠がそこで途切れてしまう。

function quoteLevelOf(line) {
  const prefix = QUOTE_PREFIX.exec(line);
  return prefix ? prefix[0].split(">").length - 1 : 0;
}

// 引用の中の <details> の行で行頭の > を1つ読み、Obsidian が引用の記号に付けるのと同じ名前を返す。
function readQuoteMarkInsideDetails(stream, state) {
  if (!state.quote) return null;
  const before = stream.string.slice(0, stream.pos);
  if (!/^(?: {0,3}> ?)*$/.test(before)) return null;
  const level = (before.match(/>/g) || []).length + 1;
  if (level > state.quote) return null;
  const xml = htmlTagState(state);
  if (!xml || !detailsContextOf(xml)) return null;
  if (!stream.match(/^ {0,3}> ?/)) return null;

  const style = `formatting formatting-quote formatting-quote-${level} quote quote-${level}`;
  const hasNextMark = level < state.quote && /^ {0,3}>/.test(stream.string.slice(stream.pos));
  if (hasNextMark) return style;
  return `${style} line-HyperMD-quote line-HyperMD-quote-${level} line-parse-next`;
}

// Obsidianの Markdown の読み方（hypermd）を差し替えて、details の中の読み方を直す。
class DetailsParserFix {
  constructor() {
    // Obsidianは、ノート、canvas のカード、表のセルで別々の読み方を使うので、それぞれを差し替える
    this.originalTokens = new Map();
  }

  // この読み方をはじめて差し替えたときだけ true を返す。
  install(state) {
    const lang = state.facet(language);
    const parser = lang ? lang.streamParser : null;
    if (!parser || typeof parser.token !== "function" || this.originalTokens.has(parser)) return false;

    const originalToken = parser.token;
    this.originalTokens.set(parser, originalToken);
    const outsideTag = readStateOutsideTag(parser);
    if (!outsideTag) return false;

    parser.token = function (stream, st) {
      const quoteMark = readQuoteMarkInsideDetails(stream, st);
      if (quoteMark) return quoteMark;
      if (readTextInsideDetails(stream, st, outsideTag)) return null;
      return originalToken.call(this, stream, st);
    };
    return true;
  }

  uninstall() {
    for (const [parser, originalToken] of this.originalTokens) parser.token = originalToken;
    this.originalTokens.clear();
  }
}

// 開いているエディタを、差し替えた読み方で最初から読み直させる。
// 本文を書き換えずに読み直させる方法がないので、言語を一瞬だけ別のものに替えて元に戻す。
const reparseCompartment = new Compartment();
const PLAIN_LANGUAGE = StreamLanguage.define({
  token(stream) {
    stream.skipToEnd();
    return null;
  },
});

// newView は、いま開かれたエディタ。canvas のカードのように、ノートの一覧に出てこないものもある。
function reparseAllEditors(app, newView) {
  const views = new Set([newView]);
  for (const leaf of app.workspace.getLeavesOfType("markdown")) {
    if (leaf.view && leaf.view.editor) views.add(leaf.view.editor.cm);
  }
  for (const cm of views) {
    if (!cm || !/<details/i.test(cm.state.doc.toString())) continue;
    cm.dispatch({ effects: reparseCompartment.reconfigure(Prec.highest(language.of(PLAIN_LANGUAGE))) });
    cm.dispatch({ effects: reparseCompartment.reconfigure([]) });
  }
}

// ---------------------------------------------------------------------------
// 編集画面（ライブプレビュー）：タグはそのままの文字、中身は普通に描く
// ---------------------------------------------------------------------------
//
// Obsidianは <details> を生のHTMLとみなし、div.cm-html-embed という箱にまとめて流し込む。
// この箱はObsidian自身が作るもので、装飾の優先度では奪えない。
// そこで箱を奪い合うのをやめ、できあがった箱の中身だけを差し替える。

const HTML_BOX_SELECTOR = ".cm-html-embed";

function sourcePathOf(state) {
  const info = state.field(obsidian.editorInfoField, false);
  return info && info.file ? info.file.path : "";
}

// ```js を「JavaScript」のように直す。Obsidianが編集画面のラベルで使っているのと同じ手順。
function languageName(lang) {
  try {
    const info = window.CodeMirror.findModeByName(lang);
    if (info && info.name && info.name !== "null") return info.name;
  } catch (e) {
    // CodeMirrorが取れないObsidianでは、書いたままの文字を出す
  }
  return lang;
}

// コードブロックの右上に言語名のラベルを付ける。Obsidian標準の見た目に合わせるため。
function addCodeFlair(wrap) {
  for (const pre of Array.from(wrap.querySelectorAll("pre"))) {
    if (pre.querySelector(".details-fold-flair")) continue;
    const code = pre.querySelector("code");
    if (!code) continue;
    const m = /(?:^|\s)language-(\S+)/.exec(code.className || "");
    if (!m) continue;
    pre.createSpan({ cls: "details-fold-flair", text: languageName(m[1]) });
  }
}

function isTagLine(line) {
  // details の中に書いた引用の行は、タグがあっても引用の一部として描く
  if (QUOTE_PREFIX.test(line)) return false;
  return !!matchOpen(line) || matchSummary(line) !== null || matchClose(line) !== null;
}

// blankIdx 行目の空行の後ろに、chunk のリストの続きが字下げして書かれているかどうか。
// 続きをリストと別に描くと、字下げのせいでコードブロックとして表示されてしまう。
function continuesList(chunk, lines, blankIdx, to) {
  if (!chunk.some((line) => /^\s*(?:[-*+]|\d+[.)])\s/.test(line))) return false;
  for (let i = blankIdx + 1; i <= to; i++) {
    if (lines[i].trim() !== "") return /^(?: {2}|\t)/.test(lines[i]) && !isTagLine(lines[i]);
  }
  return false;
}

// [from, to] の行を、タグの行はそのままの文字、それ以外はMarkdownとして描く。
// 空行は空行のまま残すので、書いたとおりの行の並びで見える。
async function renderRawTagsBlock(app, lines, from, to, container, sourcePath, component) {
  let chunk = [];
  let fence = null;

  const flush = async () => {
    if (chunk.length === 0) return;
    const md = chunk.join("\n");
    chunk = [];
    if (md.trim() === "") return;
    // markdown-rendered を付けると、コードブロックや表にObsidian標準のスタイルが当たる
    const wrap = container.createDiv({ cls: "details-fold-md markdown-rendered" });
    await obsidian.MarkdownRenderer.render(app, guardFrontmatter(md), wrap, sourcePath, component);
    addCodeFlair(wrap);
  };

  for (let i = from; i <= to; i++) {
    const line = lines[i];
    if (line === undefined) continue;

    // コードブロックの中は、空行もタグに見える行もそのまま中身として扱う
    const step = stepFence(fence, line);
    fence = step.fence;
    if (step.inCode) {
      chunk.push(line);
      continue;
    }

    if (isTagLine(line)) {
      await flush();
      container.createDiv({ cls: "details-fold-tag", text: line });
      continue;
    }

    if (line.trim() === "") {
      if (continuesList(chunk, lines, i, to)) {
        chunk.push(line);
        continue;
      }
      await flush();
      container.createDiv({ cls: "details-fold-blank" });
      continue;
    }

    chunk.push(line);
  }

  await flush();
}

// 行頭の > を level 個だけ取り除く。details の中に書いた引用の > は残す。
function stripQuoteLevels(line, level) {
  return line.replace(new RegExp(`^(?: {0,3}> ?){0,${level}}`), "");
}

// リストの中の details は全体が字下げされているので、1行目の字下げと同じ幅をすべての行から取り除く。
function removeOuterIndent(lines) {
  const indent = /^\s*/.exec(lines[0])[0].length;
  return lines.map((line) => line.slice(Math.min(indent, /^\s*/.exec(line)[0].length)));
}

// 引用の中の details を、引用の深さぶんの枠で囲む。中身を描く場所を返す。
function createQuoteFrames(box, level) {
  let frame = box;
  for (let i = 0; i < level; i++) frame = frame.createDiv({ cls: "details-fold-quote" });
  return frame;
}

function livePreviewExtension(plugin) {
  return ViewPlugin.fromClass(
    class {
      constructor(view) {
        // 読み方を差し替える前に読み終えた部分があるので、差し替えたら読み直させる
        if (plugin.parserFix.install(view.state)) {
          window.setTimeout(() => reparseAllEditors(plugin.app, view), 0);
        }
        this.component = new obsidian.Component();
        this.component.load();
        this.timer = null;
        this.heights = new WeakMap();
        // 画像などで箱の高さが後から変わったら、CodeMirrorに測り直させる
        this.observer =
          typeof ResizeObserver === "function"
            ? new ResizeObserver((entries) => {
                let changed = false;
                for (const entry of entries) {
                  const el = entry.target;
                  const height = el.offsetHeight;
                  // 表示範囲の外に出ると0になる。高さが変わったわけではないので無視する
                  if (height === 0 || this.heights.get(el) === height) continue;
                  this.heights.set(el, height);
                  changed = true;
                }
                if (changed && this.view) this.view.requestMeasure();
              })
            : null;
        this.schedule(view);
      }

      update() {
        this.schedule(this.view);
      }

      schedule(view) {
        if (view) this.view = view;
        if (this.timer !== null) return;
        // 描き直しの最中にCodeMirrorのDOMを触らないよう、更新が終わってから動かす
        this.timer = window.setTimeout(() => {
          this.timer = null;
          try {
            this.apply();
          } catch (e) {
            console.error("[details-fold] 編集画面の描き直しに失敗しました", e);
          }
        }, 0);
      }

      apply() {
        const view = this.view;
        if (!view || !plugin.settings.livePreview) return;
        const boxes = view.contentDOM.querySelectorAll(HTML_BOX_SELECTOR);
        if (boxes.length === 0) return;

        const { lines } = plugin.cache.get(view.state.doc.toString());
        const sourcePath = sourcePathOf(view.state);
        const owned = [];

        for (const box of boxes) {
          const range = this.rangeOf(view, box, lines);
          if (!range) continue;
          owned.push(box);
          const raw = rawTextOf(lines, range.from, range.to);
          // 同じ内容を描き直さない（Obsidianは箱を作り直すことがあるので毎回確かめる）
          if (box.dataset.detailsFoldRaw === raw) continue;
          box.dataset.detailsFoldRaw = raw;
          box.addClass("details-fold-box");
          box.empty();
          const quoteLevel = quoteLevelOf(lines[range.from]);
          // 描いている途中で次の描き直しが始まっても中身が混ざらないよう、毎回新しい入れ物に描く
          const target = createQuoteFrames(box.createDiv(), quoteLevel);
          const body = removeOuterIndent(
            lines.slice(range.from, range.to + 1).map((line) => stripQuoteLevels(line, quoteLevel))
          );
          // CodeMirrorは箱の高さを先に見積もっている。描き終わってから測り直させないと、
          // スクロールしたときに表示範囲の計算がずれて下が真っ白になる。
          renderRawTagsBlock(plugin.app, body, 0, body.length - 1, target, sourcePath, this.component)
            .then(() => view.requestMeasure())
            .catch((e) => console.error("[details-fold] 箱の中身を描けませんでした", e));
        }

        if (this.observer) {
          // 作り直されて外れた古い箱を観察したままにしないよう、毎回つなぎ直す
          this.observer.disconnect();
          for (const box of owned) this.observer.observe(box);
        }
      }

      // 箱がソースのどの行に対応するかを求める。details のタグで始まっていなければ対象外。
      rangeOf(view, box, lines) {
        let pos;
        try {
          pos = view.posAtDOM(box);
        } catch (e) {
          return null;
        }
        const doc = view.state.doc;
        for (const candidate of [pos, pos - 1]) {
          if (candidate < 0 || candidate > doc.length) continue;
          const info = view.lineBlockAt(candidate);
          const from = doc.lineAt(info.from).number - 1;
          const to = doc.lineAt(info.to).number - 1;
          if (lines[from] === undefined) continue;
          if (isTagLine(stripQuotePrefix(lines[from]))) return { from, to };
        }
        return null;
      }

      destroy() {
        if (this.timer !== null) window.clearTimeout(this.timer);
        if (this.observer) this.observer.disconnect();
        this.component.unload();
      }
    }
  );
}

// ---------------------------------------------------------------------------
// 設定画面
// ---------------------------------------------------------------------------

class DetailsFoldSettingTab extends obsidian.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();

    new obsidian.Setting(containerEl)
      .setName("閲覧モードで有効にする")
      .setDesc("閲覧モードで <details> をGitHubと同じ折りたたみとして描く")
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.readingView).onChange(async (value) => {
          this.plugin.settings.readingView = value;
          await this.plugin.saveSettings();
        })
      );

    new obsidian.Setting(containerEl)
      .setName("編集画面で有効にする")
      .setDesc(
        "編集画面で details のタグをそのままの文字で出し、中身だけを普通に描く。オフに戻したときは Cmd+R で読み込み直す"
      )
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.livePreview).onChange(async (value) => {
          this.plugin.settings.livePreview = value;
          await this.plugin.saveSettings();
        })
      );
  }
}

// ---------------------------------------------------------------------------
// 本体
// ---------------------------------------------------------------------------

module.exports = class DetailsFoldPlugin extends obsidian.Plugin {
  cache = new BlockCache();
  openState = new OpenState();
  parserFix = new DetailsParserFix();

  async onload() {
    await this.loadSettings();
    this.addSettingTab(new DetailsFoldSettingTab(this.app, this));
    this.register(() => this.parserFix.uninstall());
    this.registerEditorExtension([reparseCompartment.of([]), livePreviewExtension(this)]);

    this.addCommand({
      id: "diagnose",
      name: "診断情報をコンソールに出す",
      callback: () => this.diagnose(),
    });

    this.registerMarkdownPostProcessor(async (el, ctx) => {
      if (!this.settings.readingView) {
        setSectionRole(el, null);
        return;
      }
      const info = ctx.getSectionInfo(el);
      // ファイルのセクションとして描かれたものだけを扱う（埋め込みやポップアップの中では何もしない）
      if (!info) return;

      const { lines, blocks } = this.cache.get(info.text);
      const plan = planSection(lines, blocks, info.lineStart, info.lineEnd);
      setSectionRole(el, plan);
      // セクションが描き直された = 本文が書き換わったということなので、ほかのセクションも合っているか確かめる
      this.scheduleRefreshStaleSections();
      if (!plan || plan.hidden) return;

      const child = new obsidian.MarkdownRenderChild(el);
      ctx.addChild(child);
      // el の中身は Obsidian が描き直したばかりなので、前に描いた内容の記録を捨てる
      el.detailsFoldRaw = null;
      await renderIntoHost(this, el, lines, plan.range, ctx.sourcePath, child);
      watchHeight(this.app, el, child);
    });

    this.registerEvent(this.app.workspace.on("layout-change", () => this.scheduleRefreshStaleSections()));
    this.registerEvent(this.app.metadataCache.on("changed", () => this.scheduleRefreshStaleSections()));
    this.register(() => window.clearTimeout(this.refreshTimer));
  }

  // Obsidian が新しい文章を読み終えるのを待ってから、閲覧モードのずれたセクションを描き直す。
  scheduleRefreshStaleSections(retriesLeft = 20) {
    window.clearTimeout(this.refreshTimer);
    this.refreshTimer = window.setTimeout(() => {
      if (!this.settings.readingView) return;
      let allRead = true;
      for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
        const view = leaf.view;
        if (!view.getMode || view.getMode() !== "preview" || !view.previewMode.renderer) continue;
        if (!refreshStaleSections(this, view.previewMode.renderer)) allRead = false;
      }
      if (!allRead && retriesLeft > 0) this.scheduleRefreshStaleSections(retriesLeft - 1);
    }, 50);
  }

  // うまく動かないときに、どこで止まっているかを見るためのコマンド。
  diagnose() {
    const out = {
      obsidian: obsidian.apiVersion,
      settings: this.settings,
    };
    const view = this.app.workspace.getActiveViewOfType(obsidian.MarkdownView);
    const cm = view && view.editor ? view.editor.cm : null;
    if (!cm) {
      out.editor = "エディタが取れなかった（閲覧モードで開いている可能性）";
    } else {
      const { blocks } = this.cache.get(cm.state.doc.toString());
      out.blockCount = blocks.length;
      out.blockLines = blocks.map((b) => `${b.from + 1}-${b.to + 1}`);
      const boxes = Array.from(cm.contentDOM.querySelectorAll(HTML_BOX_SELECTOR));
      out.boxCount = boxes.length;
      out.boxes = boxes.map((box) => {
        let pos = null;
        try {
          pos = cm.posAtDOM(box);
        } catch (e) {
          pos = `取れなかった: ${e && e.message}`;
        }
        let lineRange = null;
        if (typeof pos === "number") {
          const info = cm.lineBlockAt(pos);
          lineRange = `${cm.state.doc.lineAt(info.from).number}-${cm.state.doc.lineAt(info.to).number}`;
        }
        return {
          lineRange,
          rewritten: box.dataset.detailsFoldRaw !== undefined,
          head: box.textContent.slice(0, 40),
        };
      });
    }
    console.log("[details-fold] 診断", out);
    new obsidian.Notice("診断情報をコンソールに出しました");
  }

  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings() {
    await this.saveData(this.settings);
    this.refreshAll();
  }

  // 設定を変えたときに、開いているノートの表示をその場で作り直す。
  refreshAll() {
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      const view = leaf.view;
      if (view && view.previewMode && view.previewMode.rerender) view.previewMode.rerender(true);
      const cm = view && view.editor ? view.editor.cm : null;
      if (cm) {
        for (const box of cm.contentDOM.querySelectorAll(HTML_BOX_SELECTOR)) {
          delete box.dataset.detailsFoldRaw;
        }
      }
    }
  }
};
