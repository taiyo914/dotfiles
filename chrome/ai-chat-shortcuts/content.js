// claude.ai / Gemini / ChatGPT / Muse の入力欄で、Enter を改行（Shift + Enter）にする。
// また、ページのどこにいても、Ctrl + N で新しいチャットを開き、Ctrl + Y で AI の最新の回答をコピーする。
// 最新の回答がまだないときは、Ctrl + Y で自分が最後に送ったメッセージをコピーする。
//
// 押されたキーのイベントを止めて別のイベントを作り直すと、サイト側が「本物のキー入力ではない」と判断して無視することがある。
// そこで、押されたキーのイベントはそのまま流し、サイトから見える key や shiftKey の値だけを書き換える。
// サイトのスクリプトから書き換えた値が見えるように、manifest.json で "world": "MAIN" を指定している。
// サイトのキー処理より先に書き換えるため、ページの読み込み開始時に window のキャプチャで受け取る。

window.addEventListener(
  "keydown",
  (event) => {
    if (!event.isTrusted) return;
    if (isImeComposing(event)) return;

    if (isCtrlWith("KeyN", event)) {
      openNewChat(event);
      return;
    }

    if (isCtrlWith("KeyY", event)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) copyLatestReplyOrPrompt();
      return;
    }

    if (event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return;
    if (!isTextEditor(event.target)) return;

    if (event.key === "Enter") disguiseAsShiftEnter(event);
  },
  true
);

// 日本語入力で変換を確定するための Enter は書き換えない
function isImeComposing(event) {
  return event.isComposing || event.keyCode === 229;
}

// 検索ボックスなどの 1 行の入力欄は対象にしない
function isTextEditor(el) {
  if (!(el instanceof HTMLElement)) return false;
  return el.isContentEditable || el.tagName === "TEXTAREA";
}

function isCtrlWith(code, event) {
  return event.code === code && event.ctrlKey && !event.shiftKey && !event.metaKey && !event.altKey;
}

function openNewChat(event) {
  if (location.hostname === "muse.ai") {
    openNewMuseSideChat(event);
  } else {
    disguiseAsCmdShiftO(event);
  }
}

// Muse には新しいチャットを開くショートカットがないので、「新しいサイドチャット」ボタンを代わりに押す。
// サイドバーを閉じているときなど、ボタンがページにないときは、ボタンを押したときと同じ URL に移る。
function openNewMuseSideChat(event) {
  event.preventDefault();
  event.stopImmediatePropagation();
  if (event.repeat) return;

  const newSideChatButton = document.querySelector('[data-testid="hatch-chat-compose"]');
  if (newSideChatButton) {
    newSideChatButton.click();
  } else {
    location.assign("/thread/new");
  }
}

// Cmd + Shift + O は、claude.ai / Gemini / ChatGPT に最初からある「新しいチャット」のショートカット
function disguiseAsCmdShiftO(event) {
  overrideProperties(event, {
    key: "o",
    code: "KeyO",
    keyCode: 79,
    which: 79,
    ctrlKey: false,
    metaKey: true,
    shiftKey: true,
  });
}

// 各サイトのコピーボタンを代わりに押す。
// 回答を書いている途中など、最新の回答にまだコピーボタンがないときは、自分が最後に送ったメッセージのコピーボタンを押す。
function copyLatestReplyOrPrompt() {
  switch (location.hostname) {
    case "claude.ai":
      copyLatestClaudeReplyOrPrompt();
      break;
    case "gemini.google.com":
      lastVisible('[data-testid="user-turn-copy-button"], [data-testid="response-copy-button"]')?.click();
      break;
    case "chatgpt.com":
      copyLatestChatGptReplyOrPrompt();
      break;
    case "muse.ai":
      copyLatestMuseReplyOrPrompt();
      break;
  }
}

function copyLatestClaudeReplyOrPrompt() {
  const replyCopyButton = lastVisible(
    '[data-testid="user-message-actions"], [data-testid="assistant-message"]'
  )?.querySelector('[data-testid="message-actions"] [data-testid="action-bar-copy"]');
  const promptCopyButton = lastVisible('[data-testid="user-message-actions"] [data-testid="action-bar-copy"]');
  (replyCopyButton ?? promptCopyButton)?.click();
}

// ChatGPT は、長いチャットで上にスクロールすると、一番下の回答をページから外す。
// そのときは一番下まで移動して回答が戻るのを待ち、コピーしてから元の位置に戻る。
async function copyLatestChatGptReplyOrPrompt() {
  const findLastTurn = () => lastVisible("[data-turn-key]");
  const lastTurn = findLastTurn();
  if (!lastTurn) return;

  const scroller = closestScroller(lastTurn);
  if (!scroller || !hasMoreThanOneScreenBelow(lastTurn, scroller)) {
    clickChatGptCopyButton(lastTurn);
    return;
  }

  const originalScrollTop = scroller.scrollTop;
  scroller.scrollTo({ top: scroller.scrollHeight, behavior: "instant" });
  await waitFor(() => findLastTurn() !== lastTurn && findChatGptReplyCopyButton(findLastTurn()));
  clickChatGptCopyButton(findLastTurn());
  scroller.scrollTo({ top: originalScrollTop, behavior: "instant" });
}

function clickChatGptCopyButton(turn) {
  (findChatGptReplyCopyButton(turn) ?? findChatGptPromptCopyButton(turn))?.click();
}

// 自分のメッセージやコードのコピーボタンは [data-transcript-key] の中にあり、回答全体のコピーボタンは外にある
function findChatGptReplyCopyButton(turn) {
  return findCopyLabeledButtons(turn).find((button) => !button.closest("[data-transcript-key]"));
}

function findChatGptPromptCopyButton(turn) {
  return findCopyLabeledButtons(turn).findLast((button) => button.closest('[data-transcript-key^="user-message"]'));
}

function findCopyLabeledButtons(turn) {
  return [...turn.querySelectorAll("button")].filter((button) =>
    /コピー|copy/i.test(button.getAttribute("aria-label") ?? "")
  );
}

// Muse の回答にはコピーボタンがないので、「…」メニューを開いて「コピー」を押す
async function copyLatestMuseReplyOrPrompt() {
  const lastMessage = lastVisible("[data-message-item]");
  const menuButton =
    lastMessage?.dataset.messageRole === "assistant" &&
    lastMessage.querySelector('[data-pel-click="chat_message_overflow_open"]');
  if (!menuButton) {
    lastVisible('[data-message-role="user"] [data-pel-click="chat_copy_response"]')?.click();
    return;
  }

  // メニューが閉じると「…」ボタンにフォーカスが移るので、元の場所（入力欄など）に戻す
  const previouslyFocused = document.activeElement;
  menuButton.addEventListener("focus", () => previouslyFocused?.focus(), {
    once: true,
    signal: AbortSignal.timeout(2000),
  });

  // このメニューは click では開かず、pointerdown で開く
  menuButton.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0 }));
  const copyItem = await waitFor(() => document.querySelector('[role="menu"] [data-pel-click="chat_copy_response"]'));
  copyItem?.click();
}

// ChatGPT は、前に開いていたチャットの回答も隠したままページに残すので、見えている要素だけから選ぶ
function lastVisible(selector) {
  return [...document.querySelectorAll(selector)].filter((el) => el.checkVisibility()).at(-1);
}

function closestScroller(el) {
  for (let parent = el.parentElement; parent; parent = parent.parentElement) {
    const isScrollable = /auto|scroll/.test(getComputedStyle(parent).overflowY);
    if (isScrollable && parent.scrollHeight > parent.clientHeight) return parent;
  }
  return null;
}

function hasMoreThanOneScreenBelow(el, scroller) {
  const contentBottom = scroller.getBoundingClientRect().top - scroller.scrollTop + scroller.scrollHeight;
  return contentBottom - el.getBoundingClientRect().bottom > scroller.clientHeight;
}

// find が見つけたものを返す。1秒待っても見つからなければ undefined を返す
async function waitFor(find) {
  const deadline = performance.now() + 1000;
  while (performance.now() < deadline) {
    const found = find();
    if (found) return found;
    await new Promise(requestAnimationFrame);
  }
}

function disguiseAsShiftEnter(event) {
  overrideProperties(event, { shiftKey: true });
}

function overrideProperties(event, values) {
  for (const [name, value] of Object.entries(values)) {
    Object.defineProperty(event, name, { get: () => value });
  }
}
