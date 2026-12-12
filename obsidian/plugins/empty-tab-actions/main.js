const obsidian = require("obsidian");

const ACTIONS = [
  { commandId: "new-dated-note:create", label: "新規ノート", icon: "lucide-square-pen" },
  { commandId: "switcher:open", label: "ファイルに移動する", icon: "lucide-search" },
  { commandId: "task-kanban:open-board", label: "TASKS を開く", icon: "lucide-square-kanban" },
];

// 見た目は Obsidian が作るボタンと同じクラスにそろえ、右にショートカットも出す
function createActionButton(app, actionListEl, { commandId, label, icon }) {
  const buttonEl = actionListEl.createDiv({
    cls: "text-icon-button tappable mod-pill empty-state-action",
    attr: { tabIndex: 0, role: "button" },
  });
  obsidian.setIcon(buttonEl.createSpan("text-button-icon"), icon);
  buttonEl.createSpan({ cls: "text-button-label", text: label });
  const hotkey = app.hotkeyManager.printHotkeyForCommand(commandId);
  if (hotkey) buttonEl.createSpan({ cls: "empty-state-hotkey", text: " " + hotkey });
  buttonEl.addEventListener("click", () => app.commands.executeCommandById(commandId));
}

// Obsidian が作ったボタンを消して、ACTIONS のボタンだけを並べる
// 使えないコマンド（そのコマンドのプラグインをオフにしているときなど）のボタンは出さない
function replaceActionButtons(app, actionListEl) {
  actionListEl.empty();
  for (const action of ACTIONS) {
    if (!app.commands.findCommand(action.commandId)) continue;
    createActionButton(app, actionListEl, action);
  }
}

class EmptyTabActionsPlugin extends obsidian.Plugin {
  async onload() {
    this.patchedPrototype = null;
    this.app.workspace.onLayoutReady(() => this.patchEmptyViews());
    this.registerEvent(this.app.workspace.on("layout-change", () => this.patchEmptyViews()));
  }

  onunload() {
    if (!this.patchedPrototype) return;
    this.patchedPrototype.updateActions = this.originalUpdateActions;
    this.rerenderEmptyViews();
  }

  // 新規タブの画面のクラスは公開されていないので、開いている新規タブから取り出して、ボタンを作る処理に割り込む
  // 一度割り込めば、そのあとに開く新規タブも同じボタンになる
  patchEmptyViews() {
    if (this.patchedPrototype) return;
    const emptyLeaf = this.app.workspace.getLeavesOfType("empty")[0];
    if (!emptyLeaf) return;

    const prototype = Object.getPrototypeOf(emptyLeaf.view);
    const originalUpdateActions = prototype.updateActions;
    if (typeof originalUpdateActions !== "function") return;

    const app = this.app;
    prototype.updateActions = function (...args) {
      const result = originalUpdateActions.apply(this, args);
      replaceActionButtons(app, this.actionListEl);
      return result;
    };
    this.patchedPrototype = prototype;
    this.originalUpdateActions = originalUpdateActions;
    this.rerenderEmptyViews();
  }

  rerenderEmptyViews() {
    for (const leaf of this.app.workspace.getLeavesOfType("empty")) {
      leaf.view.updateActions();
    }
  }
}

module.exports = EmptyTabActionsPlugin;
