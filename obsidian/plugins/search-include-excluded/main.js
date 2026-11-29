const obsidian = require("obsidian");

// オンオフの状態を、この端末の Obsidian に保存するときの名前
// saveLocalStorage は false を渡すと値を消してしまうので、"on" / "off" の文字で保存する
const STORAGE_KEY = "search-include-excluded";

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
