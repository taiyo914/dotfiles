const obsidian = require("obsidian");

// フォーカスがあるウィンドウのノートの画面（サイドバーを除く）に、新規タブの画面以外のタブがあるか
// サイドバーにフォーカスがあるときは、サイドバーがあるメインのウィンドウを調べる
function hasOpenNoteInActiveWindow(workspace) {
  const activeLeaf = workspace.getActiveViewOfType(obsidian.View)?.leaf;
  const container = activeLeaf ? activeLeaf.getContainer() : workspace.rootSplit;
  let hasOpenNote = false;
  workspace.iterateLeaves(container, (leaf) => {
    if (leaf.view.getViewType() !== "empty") hasOpenNote = true;
  });
  return hasOpenNote;
}

class CloseTabOrWindowPlugin extends obsidian.Plugin {
  async onload() {
    this.addCommand({
      id: "close",
      name: "Close tab, or close window if no notes are open",
      callback: () => {
        const commandId = hasOpenNoteInActiveWindow(this.app.workspace)
          ? "workspace:close"
          : "workspace:close-window";
        this.app.commands.executeCommandById(commandId);
      },
    });
  }
}

module.exports = CloseTabOrWindowPlugin;
