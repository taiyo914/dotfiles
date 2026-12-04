const obsidian = require("obsidian");

// オンオフの状態を、この端末の Obsidian に保存するときの名前
// saveLocalStorage は false を渡すと値を消してしまうので、"on" / "off" の文字で保存する
const STORAGE_KEY = "search-include-excluded";

// どの PC でも「除外するファイル」に入れておくフォルダー
const FOLDERS_TO_EXCLUDE = ["scripts/", "claude-logs/"];

// 「除外するファイル」に FOLDERS_TO_EXCLUDE のうち足りないものを足す
// 新しい配列を渡すのは、同じ配列のままだと Obsidian が変更に気づかず、除外が反映されないため
function addFoldersToExclude(vault) {
  const filters = vault.getConfig("userIgnoreFilters") ?? [];
  const missingFolders = FOLDERS_TO_EXCLUDE.filter((folder) => !filters.includes(folder));
  if (missingFolders.length > 0) vault.setConfig("userIgnoreFilters", [...filters, ...missingFolders]);
}

// サイドバーの検索の画面だけに渡す app を作る
// オンのときは「除外するファイルか」を聞かれても「除外していない」と答え、それ以外は本物の app にそのまま任せる
// app 全体の設定を変えないのは、[[ のリンク候補や cmd + O の結果には影響を出さないため
function createAppForSearch(realApp, includesExcluded) {
  const metadataCache = new Proxy(realApp.metadataCache, {
    get(target, property) {
      if (property === "isUserIgnored" && includesExcluded()) return () => false;
      return Reflect.get(target, property, target);
    },
  });
  return new Proxy(realApp, {
    get(target, property) {
      if (property === "metadataCache") return metadataCache;
      return Reflect.get(target, property, target);
    },
  });
}

class SearchIncludeExcludedPlugin extends obsidian.Plugin {
  async onload() {
    addFoldersToExclude(this.app.vault);
    this.includesExcluded = this.app.loadLocalStorage(STORAGE_KEY) !== "off";
    this.patchedViews = new Map();
    this.app.workspace.onLayoutReady(() => this.patchSearchViews());
    this.registerEvent(this.app.workspace.on("layout-change", () => this.patchSearchViews()));
  }

  onunload() {
    for (const [view, { realApp, settingEl }] of this.patchedViews) {
      view.app = realApp;
      settingEl.remove();
      this.rerunSearch(view);
    }
    this.patchedViews.clear();
  }

  // 検索の画面の app を差し替え、検索の設定の欄（スライダーのアイコンで開く欄）にオンオフを足す
  patchSearchViews() {
    for (const leaf of this.app.workspace.getLeavesOfType("search")) {
      const view = leaf.view;
      if (this.patchedViews.has(view) || !view.searchParamsContainerEl) continue;

      const realApp = view.app;
      view.app = createAppForSearch(realApp, () => this.includesExcluded);
      const setting = new obsidian.Setting(view.searchParamsContainerEl)
        .setName("除外したファイルも検索する")
        .setClass("mod-toggle")
        .addToggle((toggle) =>
          toggle.setValue(this.includesExcluded).onChange((value) => this.setIncludesExcluded(value))
        );
      this.patchedViews.set(view, { realApp, settingEl: setting.settingEl });
      this.rerunSearch(view);
    }
  }

  setIncludesExcluded(value) {
    this.includesExcluded = value;
    this.app.saveLocalStorage(STORAGE_KEY, value ? "on" : "off");
    for (const view of this.patchedViews.keys()) this.rerunSearch(view);
  }

  rerunSearch(view) {
    if (view.searchComponent?.getValue()) view.startSearch();
  }
}

module.exports = SearchIncludeExcludedPlugin;
