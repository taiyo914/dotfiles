const obsidian = require("obsidian");

// 今のノートを複製せずに、空のペイン（新規タブと同じ画面）を分割して開き、そこにフォーカスを移す
// 空のペインからは「新規ノート」や「ファイルに移動する」で開くノートを選べる
function splitIntoEmptyPane(app, direction) {
  const newLeaf = app.workspace.getLeaf("split", direction);
  app.workspace.setActiveLeaf(newLeaf, { focus: true });
}

class SplitEmptyPanePlugin extends obsidian.Plugin {
  async onload() {
    this.addCommand({
      id: "split-right",
      name: "Split right into an empty pane",
      callback: () => splitIntoEmptyPane(this.app, "vertical"),
    });
    this.addCommand({
      id: "split-down",
      name: "Split down into an empty pane",
      callback: () => splitIntoEmptyPane(this.app, "horizontal"),
    });
  }
}

module.exports = SplitEmptyPanePlugin;
