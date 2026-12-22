// Cmd+F で Perl の正規表現が使える検索窓を出し、一致した文字に色をつけて移動する。

// 一致が多すぎるページや時間のかかる正規表現で、画面が長く固まらないようにする上限
const MAX_MATCHES = 10000;
const MAX_SEARCH_MS = 1000;

// 検索窓に自動で入れる選択文字の長さの上限。全選択したまま Cmd+F を押したときは入れない
const MAX_SELECTION_LENGTH = 1000;

const TYPING_DELAY_MS = 80;
const PAGE_CHANGE_DELAY_MS = 500;

const MATCH_HIGHLIGHT = "perl-regex-find-match";
const CURRENT_HIGHLIGHT = "perl-regex-find-current";

const BAR_CSS = `
  :host {
    all: initial;
    display: block;
    position: fixed;
    inset: 12px 16px auto auto;
    width: min(760px, calc(100vw - 32px));
    z-index: 2147483647;
    color-scheme: light dark;
  }
  .bar {
    box-sizing: border-box;
    padding: 8px;
    border: 1px solid light-dark(#d0d3d9, #4a4d52);
    border-radius: 10px;
    background: light-dark(#fff, #292a2d);
    color: light-dark(#202124, #e8eaed);
    box-shadow: 0 4px 16px rgb(0 0 0 / 0.25);
    font: 13px/1.4 system-ui, sans-serif;
  }
  .row { display: flex; align-items: center; gap: 4px; }
  input {
    flex: 1;
    min-width: 0;
    padding: 6px 8px;
    border: none;
    outline: none;
    background: transparent;
    color: inherit;
    font: 14px/1.4 ui-monospace, Menlo, monospace;
  }
  .count { padding: 0 8px; white-space: nowrap; color: light-dark(#5f6368, #9aa0a6); }
  button {
    min-width: 28px;
    height: 28px;
    padding: 0 6px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: inherit;
    font: 13px/1 ui-monospace, Menlo, monospace;
    cursor: pointer;
  }
  button:hover { background: light-dark(#eceef1, #3c4043); }
  button[aria-pressed="true"] { background: light-dark(#d3e3fd, #0b4a8f); }
  .message { padding: 4px 8px 0; color: light-dark(#c5221f, #f28b82); }
  .message:empty { display: none; }
`;

const state = {
  bar: null,
  ignoreCase: true,
  usesRegex: true,
  pageText: null,
  matches: [],
  currentIndex: -1,
  // 次の検索で、どの位置から後ろの一致を選ぶか。null なら画面に見えている最初の一致を選ぶ
  anchorOffset: null,
  focusBeforeOpen: null,
  hasUnsearchedInput: false,
  typingTimer: 0,
  pageChangeTimer: 0,
};

// 変わり続けるページでも検索し直せるように、待っている間に次の変化が来ても待ち時間を延ばさない
const pageObserver = new MutationObserver(() => {
  state.pageChangeTimer ||= setTimeout(searchChangedPage, PAGE_CHANGE_DELAY_MS);
});

// サイトのキー処理より先に受け取るため、ページの読み込み開始時に window のキャプチャで登録する
window.addEventListener("keydown", handleKeydown, true);
for (const type of ["keyup", "keypress", "focusin"]) {
  window.addEventListener(type, hideBarEventFromPage, true);
}

function isBarOpen() {
  return Boolean(state.bar?.host.isConnected);
}

function isBarEvent(event) {
  return isBarOpen() && event.target === state.bar.host;
}

// 検索窓に打った文字で、サイトのショートカットキーが動かないようにする
function hideBarEventFromPage(event) {
  if (isBarEvent(event)) event.stopImmediatePropagation();
}

function handleKeydown(event) {
  if (!event.isTrusted) return;
  const isCommandOnly = event.metaKey && !event.ctrlKey && !event.altKey;
  const key = event.key.toLowerCase();

  if (isCommandOnly && !event.shiftKey && key === "f") {
    handleFindShortcut(event);
  } else if (isCommandOnly && key === "g" && isBarOpen()) {
    consumeEvent(event);
    moveToMatch(event.shiftKey ? -1 : 1);
  } else if (isBarEvent(event)) {
    handleBarKeydown(event);
  }
}

// 検索窓の中でもう一度 Cmd+F を押したときは、サイトや Chrome の検索に任せる
function handleFindShortcut(event) {
  if (isBarEvent(event)) {
    closeBar();
    return;
  }
  if (document.contentType === "application/pdf" || !document.body) return;
  consumeEvent(event);
  openBar();
}

function handleBarKeydown(event) {
  const isComposing = event.isComposing || event.keyCode === 229;
  const isInputFocused = state.bar.root.activeElement === state.bar.input;
  if (!isComposing && event.key === "Escape") {
    event.preventDefault();
    closeBar();
  } else if (!isComposing && event.key === "Enter" && isInputFocused) {
    event.preventDefault();
    moveToMatch(event.shiftKey ? -1 : 1);
  }
  event.stopImmediatePropagation();
}

function consumeEvent(event) {
  event.preventDefault();
  event.stopImmediatePropagation();
}

function openBar() {
  const selection = readSelection();
  state.bar ??= createBar();
  if (!isBarOpen()) state.focusBeforeOpen = document.activeElement;
  if (selection.text) {
    state.bar.input.value = state.usesRegex ? escapeForPerlRegex(selection.text) : selection.text;
  }

  showOnTop(state.bar.host);
  state.bar.input.focus();
  state.bar.input.select();

  state.pageText = collectPageText(state.bar.host);
  state.anchorOffset = selection.node ? state.pageText.textOffsetOf(selection.node, selection.offset) : null;
  pageObserver.observe(document.documentElement, { childList: true, characterData: true, subtree: true });
  search();
}

// 開いているモーダルの外は操作できなくなるので、モーダルがあればその中に検索窓を置く
function showOnTop(host) {
  const modal = [...document.querySelectorAll("dialog:modal")].at(-1);
  const container = modal ?? document.documentElement;
  if (host.parentNode !== container) container.append(host);
  if (!host.matches(":popover-open")) host.showPopover();
}

function readSelection() {
  const field = document.activeElement;
  if (field?.localName === "textarea" || (field?.localName === "input" && field.type !== "password")) {
    const text = field.value.slice(field.selectionStart ?? 0, field.selectionEnd ?? 0);
    if (text) return { text: toSearchableSelection(text) };
  }

  const selection = getSelection();
  if (selection.isCollapsed || selection.rangeCount === 0) return { text: "" };
  const range = selection.getRangeAt(0);
  return {
    text: toSearchableSelection(selection.toString()),
    node: range.startContainer,
    offset: range.startOffset,
  };
}

function toSearchableSelection(text) {
  const trimmed = text.replaceAll("\u00a0", " ").trim();
  return trimmed.length <= MAX_SELECTION_LENGTH ? trimmed : "";
}

function closeBar() {
  cancelScheduledSearches();
  pageObserver.disconnect();
  state.bar.host.remove();
  clearHighlights();

  const current = state.matches[state.currentIndex];
  if (current) {
    getSelection().removeAllRanges();
    getSelection().addRange(toLiveRange(current.range));
  } else {
    state.focusBeforeOpen?.focus?.({ preventScroll: true });
  }
  Object.assign(state, { pageText: null, matches: [], currentIndex: -1, focusBeforeOpen: null });
}

function createBar() {
  const host = document.createElement("perl-regex-find");
  host.popover = "manual";
  const root = host.attachShadow({ mode: "closed" });
  const styleSheet = new CSSStyleSheet();
  styleSheet.replaceSync(BAR_CSS);
  root.adoptedStyleSheets = [styleSheet];

  const input = createElement("input", { type: "text", spellcheck: false, autocomplete: "off" });
  const count = createElement("span", { className: "count" });
  const message = createElement("div", { className: "message" });
  const row = createElement("div", { className: "row" });
  const container = createElement("div", { className: "bar" });
  row.append(
    input,
    count,
    createToggle("Aa", "大文字と小文字を区別する", !state.ignoreCase, (isOn) => (state.ignoreCase = !isOn)),
    createToggle(".*", "Perl の正規表現で検索する", state.usesRegex, (isOn) => (state.usesRegex = isOn)),
    createButton("↑", "前の一致（Shift+Enter）", () => moveToMatch(-1)),
    createButton("↓", "次の一致（Enter）", () => moveToMatch(1)),
    createButton("✕", "閉じる（Esc）", closeBar)
  );
  container.append(row, message);
  root.append(container);

  input.addEventListener("input", scheduleSearchForInput);
  return { host, root, input, count, message };
}

function createElement(tagName, properties) {
  return Object.assign(document.createElement(tagName), properties);
}

function createButton(label, title, onClick) {
  const button = createElement("button", { type: "button", textContent: label, title });
  button.addEventListener("click", onClick);
  return button;
}

function createToggle(label, title, isInitiallyOn, onChange) {
  const button = createButton(label, title, () => {
    const isOn = button.ariaPressed !== "true";
    button.ariaPressed = String(isOn);
    onChange(isOn);
    state.bar.input.focus();
    search();
  });
  button.ariaPressed = String(isInitiallyOn);
  return button;
}

function scheduleSearchForInput() {
  state.hasUnsearchedInput = true;
  clearTimeout(state.typingTimer);
  state.typingTimer = setTimeout(search, TYPING_DELAY_MS);
}

function cancelScheduledSearches() {
  clearTimeout(state.typingTimer);
  clearTimeout(state.pageChangeTimer);
  state.pageChangeTimer = 0;
  state.hasUnsearchedInput = false;
}

// ページの上のほうに文章が増えても、今見ている一致を選んだままにする
function searchChangedPage() {
  state.pageChangeTimer = 0;
  if (!isBarOpen()) return;
  state.pageText = collectPageText(state.bar.host);
  const current = state.matches[state.currentIndex]?.range;
  if (current) {
    state.anchorOffset = state.pageText.textOffsetOf(current.startContainer, current.startOffset) ?? state.anchorOffset;
  }
  search({ keepsScroll: !state.hasUnsearchedInput });
}

function search({ keepsScroll = false } = {}) {
  cancelScheduledSearches();
  if (!isBarOpen()) return;
  state.pageText ??= collectPageText(state.bar.host);

  const { matches, message, isTruncated } = findInPage(state.bar.input.value);
  state.matches = matches;
  state.isTruncated = isTruncated;
  state.currentIndex = chooseCurrentIndex();
  state.bar.message.textContent = message;

  const highlight = new Highlight();
  for (const { range } of matches) highlight.add(range);
  CSS.highlights.set(MATCH_HIGHLIGHT, highlight);
  showCurrentMatch({ keepsScroll });
}

function findInPage(query) {
  const result = { matches: [], message: "", isTruncated: false };
  if (!query) return result;

  let regex;
  try {
    const pattern = state.usesRegex ? query : escapeForPerlRegex(query);
    regex = compilePerlRegex(pattern, { ignoreCase: state.ignoreCase });
  } catch (error) {
    if (!(error instanceof PerlRegexError)) throw error;
    return { ...result, message: error.message };
  }

  const deadline = performance.now() + MAX_SEARCH_MS;
  for (const { start, end } of findMatches(regex, state.pageText.text)) {
    const range = state.pageText.toStaticRange(start, end);
    if (range) result.matches.push({ start, end, range });
    if (performance.now() > deadline) {
      return { ...result, isTruncated: true, message: "時間がかかりすぎるので、途中で検索を止めました" };
    }
    if (result.matches.length >= MAX_MATCHES) return { ...result, isTruncated: true };
  }
  return result;
}

function chooseCurrentIndex() {
  if (state.matches.length === 0) return -1;
  const index =
    state.anchorOffset === null
      ? state.matches.findIndex(({ range }) => toLiveRange(range).getBoundingClientRect().bottom > 0)
      : state.matches.findIndex(({ end }) => end > state.anchorOffset);
  return Math.max(index, 0);
}

function moveToMatch(step) {
  if (state.hasUnsearchedInput) {
    search();
    return;
  }
  const total = state.matches.length;
  if (total === 0) return;
  state.currentIndex = (state.currentIndex + step + total) % total;
  showCurrentMatch();
}

function showCurrentMatch({ keepsScroll = false } = {}) {
  const current = state.matches[state.currentIndex];
  const total = `${state.matches.length}${state.isTruncated ? "+" : ""}`;
  state.bar.count.textContent = state.bar.input.value ? `${state.currentIndex + 1} / ${total}` : "";
  if (!current) {
    CSS.highlights.delete(CURRENT_HIGHLIGHT);
    return;
  }

  state.anchorOffset = current.start;
  const highlight = new Highlight(current.range);
  highlight.priority = 1;
  CSS.highlights.set(CURRENT_HIGHLIGHT, highlight);
  if (!keepsScroll) scrollToRange(toLiveRange(current.range));
}

function clearHighlights() {
  CSS.highlights.delete(MATCH_HIGHLIGHT);
  CSS.highlights.delete(CURRENT_HIGHLIGHT);
}

function toLiveRange({ startContainer, startOffset, endContainer, endOffset }) {
  const range = document.createRange();
  if (!startContainer.isConnected || !endContainer.isConnected) return range;
  range.setStart(startContainer, Math.min(startOffset, startContainer.length));
  range.setEnd(endContainer, Math.min(endOffset, endContainer.length));
  return range;
}

// ページの中にスクロールできる枠があるときも見えるように、内側の枠から順に動かす
function scrollToRange(range) {
  const pageScroller = document.scrollingElement;
  let element = range.startContainer.parentElement;
  while (element && element !== pageScroller && element !== document.body) {
    if (isScrollable(element)) scrollIntoBox(element, range, element.getBoundingClientRect());
    element = element.assignedSlot ?? element.parentElement ?? element.getRootNode().host;
  }
  const barBottom = state.bar.host.getBoundingClientRect().bottom;
  scrollIntoBox(pageScroller, range, { left: 0, top: barBottom, right: innerWidth, bottom: innerHeight });
}

function isScrollable(element) {
  const isOverflowing = element.scrollHeight > element.clientHeight || element.scrollWidth > element.clientWidth;
  if (!isOverflowing) return false;
  const { overflowX, overflowY } = getComputedStyle(element);
  return /auto|scroll|hidden/.test(overflowX + overflowY);
}

function scrollIntoBox(scroller, range, box) {
  const target = range.getBoundingClientRect();
  const isVisibleVertically = target.top >= box.top && target.bottom <= box.bottom;
  const isVisibleHorizontally = target.left >= box.left && target.right <= box.right;
  scroller.scrollBy({
    top: isVisibleVertically ? 0 : (target.top + target.bottom - box.top - box.bottom) / 2,
    left: isVisibleHorizontally ? 0 : (target.left + target.right - box.left - box.right) / 2,
    behavior: "instant",
  });
}
