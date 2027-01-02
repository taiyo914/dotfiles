// claude.ai / Gemini / ChatGPT / Muse の入力欄で、Enter を改行（Shift + Enter）にする。
// また、ページのどこにいても Ctrl + N で新しいチャットを開く。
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

    if (isCtrlN(event)) {
      openNewChat(event);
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

function isCtrlN(event) {
  return event.code === "KeyN" && event.ctrlKey && !event.shiftKey && !event.metaKey && !event.altKey;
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

function disguiseAsShiftEnter(event) {
  overrideProperties(event, { shiftKey: true });
}

function overrideProperties(event, values) {
  for (const [name, value] of Object.entries(values)) {
    Object.defineProperty(event, name, { get: () => value });
  }
}
