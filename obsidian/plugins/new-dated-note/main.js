const obsidian = require("obsidian");

// 新規ノートを notes フォルダに「261129_.md」のような名前で作り、中身を templates/note.md からコピーする
const NOTE_FOLDER = "notes";
const NOTE_NAME_FORMAT = "YYMMDD_";
const TEMPLATE_FOLDER = "templates";
const TEMPLATE_PATH = `${TEMPLATE_FOLDER}/note.md`;

// 新しいマシンなどで templates/note.md がないときに、テンプレートとして作る中身
// 作ったあとは vault の templates/note.md を編集すれば、新規ノートの中身を変えられる
const DEFAULT_TEMPLATE = `---
resume_cmd:
  -
session_cwd:
---
**目次：**
%% toc-start %%
%% toc-end %%`;

// テンプレートがなければ、DEFAULT_TEMPLATE の中身で作ってから読む
async function readTemplate(vault) {
  const templateFile = vault.getFileByPath(TEMPLATE_PATH);
  if (templateFile) return vault.cachedRead(templateFile);

  if (!vault.getFolderByPath(TEMPLATE_FOLDER)) await vault.createFolder(TEMPLATE_FOLDER);
  await vault.create(TEMPLATE_PATH, DEFAULT_TEMPLATE);
  new obsidian.Notice(`テンプレート ${TEMPLATE_PATH} がなかったので作りました`);
  return DEFAULT_TEMPLATE;
}

// 同じ名前のノートがもうあれば、新しく作らずにそのノートを返す
// 名前を変える前にもう一度押したときに、同じノートが開くようにするため
async function getOrCreateTodayNote(vault) {
  const noteName = window.moment().format(NOTE_NAME_FORMAT);
  const notePath = obsidian.normalizePath(`${NOTE_FOLDER}/${noteName}.md`);
  const existingNote = vault.getFileByPath(notePath);
  if (existingNote) return existingNote;

  if (!vault.getFolderByPath(NOTE_FOLDER)) await vault.createFolder(NOTE_FOLDER);
  return vault.create(notePath, await readTemplate(vault));
}

class NewDatedNotePlugin extends obsidian.Plugin {
  async onload() {
    this.addCommand({
      id: "create",
      name: "Create new dated note",
      callback: () => this.openTodayNote(),
    });
  }

  async openTodayNote() {
    const note = await getOrCreateTodayNote(this.app.vault);
    await this.app.workspace.getLeaf(false).openFile(note, { active: true, state: { mode: "source" } });
  }
}

module.exports = NewDatedNotePlugin;
