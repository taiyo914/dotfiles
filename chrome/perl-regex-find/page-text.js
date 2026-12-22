// ページに見えている文章を1本の文字列にまとめ、文字列の位置から元の DOM の場所を引けるようにする。
// 太字やリンクで DOM が分かれていても、見た目がつながっていれば1つの文として検索できる。

// 文章として画面に出ない要素と、中の文字に色をつけられない要素
const SKIPPED_TAGS = new Set([
  "script", "style", "noscript", "template", "head", "title", "desc", "rt", "rp",
  "textarea", "input", "select", "datalist", "iframe", "object", "canvas", "video", "audio",
]);

const COLLAPSIBLE_SPACE_OR_WORD = /[ \t\r\n\f]+|[^ \t\r\n\f]+/g;

function collectPageText(ignoredElement) {
  const pageText = new PageText(ignoredElement);
  if (document.body) pageText.visitElement(document.body);
  pageText.text = pageText.chunks.join("");
  return pageText;
}

class PageText {
  constructor(ignoredElement) {
    this.ignoredElement = ignoredElement;
    this.text = "";
    this.chunks = [];
    this.length = 0;
    this.pieces = [];
    this.pendingSeparator = "";
    this.pendingSpace = null;
  }

  visitElement(element) {
    if (element === this.ignoredElement || SKIPPED_TAGS.has(element.localName)) return;
    if (element.localName === "br") return this.addSeparator("\n");
    const style = getComputedStyle(element);
    if (style.display === "none" || style.contentVisibility === "hidden") return;

    const separator = separatorFor(style.display);
    this.addSeparator(separator);
    for (const child of visibleChildNodes(element)) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        this.visitElement(child);
      } else if (child.nodeType === Node.TEXT_NODE && style.visibility === "visible") {
        this.addTextNode(child, style.whiteSpaceCollapse === "collapse");
      }
    }
    this.addSeparator(separator);
  }

  // 改行とタブが続いたときは、改行だけを残す
  addSeparator(separator) {
    if (!separator) return;
    this.pendingSpace = null;
    if (this.pendingSeparator !== "\n") this.pendingSeparator = separator;
  }

  // HTML の中の連続した空白や改行は、画面では空白1つに見えるので、空白1つにまとめる
  addTextNode(node, collapsesSpaces) {
    if (!collapsesSpaces) {
      if (node.data) this.addPiece(node, 0, node.data);
      return;
    }
    for (const { 0: chunk, index } of node.data.matchAll(COLLAPSIBLE_SPACE_OR_WORD)) {
      if (/^[ \t\r\n\f]/.test(chunk)) {
        if (!this.pendingSeparator) this.pendingSpace ??= { node, offset: index };
      } else {
        this.addPiece(node, index, chunk);
      }
    }
  }

  addPiece(node, nodeStart, chunk) {
    if (this.pendingSeparator && this.length > 0) this.appendChunk(this.pendingSeparator);
    this.pendingSeparator = "";
    if (this.pendingSpace) {
      const { node: spaceNode, offset } = this.pendingSpace;
      this.pendingSpace = null;
      this.recordPiece(spaceNode, offset, " ");
    }
    this.recordPiece(node, nodeStart, chunk.replaceAll("\u00a0", " "));
  }

  recordPiece(node, nodeStart, chunk) {
    const last = this.pieces.at(-1);
    const continuesLast =
      last?.node === node &&
      last.nodeStart + last.length === nodeStart &&
      last.textStart + last.length === this.length;
    if (continuesLast) {
      last.length += chunk.length;
    } else {
      this.pieces.push({ node, nodeStart, textStart: this.length, length: chunk.length });
    }
    this.appendChunk(chunk);
  }

  appendChunk(chunk) {
    this.chunks.push(chunk);
    this.length += chunk.length;
  }

  // 区切りの改行だけに一致したときのように、DOM に対応する文字がなければ null を返す
  toStaticRange(start, end) {
    const first = this.pieces[this.firstPieceEndingAfter(start)];
    if (!first || first.textStart >= end) return null;
    const lastIndex = this.firstPieceEndingAfter(end - 1);
    const last = this.pieces[lastIndex]?.textStart < end ? this.pieces[lastIndex] : this.pieces[lastIndex - 1];
    if (first.node !== last.node && first.node.getRootNode() !== last.node.getRootNode()) return null;

    return new StaticRange({
      startContainer: first.node,
      startOffset: first.nodeStart + Math.max(0, start - first.textStart),
      endContainer: last.node,
      endOffset: last.nodeStart + Math.min(last.length, end - last.textStart),
    });
  }

  firstPieceEndingAfter(textOffset) {
    let low = 0;
    let high = this.pieces.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      const piece = this.pieces[middle];
      if (piece.textStart + piece.length > textOffset) high = middle;
      else low = middle + 1;
    }
    return low;
  }

  textOffsetOf(node, offset) {
    const piece = this.pieces.find((piece) => piece.node === node && piece.nodeStart + piece.length >= offset);
    return piece ? piece.textStart + Math.max(0, offset - piece.nodeStart) : null;
  }
}

function separatorFor(display) {
  if (display === "table-cell") return "\t";
  return /^(?:inline|contents|ruby)/.test(display) ? "" : "\n";
}

// Web Components の中身も含めて、画面に並ぶ順に子を返す
function visibleChildNodes(element) {
  if (element.localName === "details" && !element.open) return element.querySelectorAll(":scope > summary");
  if (element.localName === "slot") {
    const assigned = element.assignedNodes();
    if (assigned.length > 0) return assigned;
  }
  return (shadowRootOf(element) ?? element).childNodes;
}

function shadowRootOf(element) {
  const isCustomElement = element instanceof HTMLElement && element.localName.includes("-");
  return isCustomElement ? chrome.dom.openOrClosedShadowRoot(element) : element.shadowRoot;
}
