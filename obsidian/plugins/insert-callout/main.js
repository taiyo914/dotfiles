const obsidian = require("obsidian");

function insertCallout(editor, header) {
  const selection = editor.getSelection();

  if (selection) {
    const quotedLines = selection
      .split("\n")
      .map((line) => (line ? `> ${line}` : ">"))
      .join("\n");
    editor.replaceSelection(`${header}\n${quotedLines}\n`);
    return;
  }

  const cursor = editor.getCursor();
  // callout の直後に空行を1行入れる
  editor.replaceRange(`${header}\n> \n> \n`, cursor);
  editor.setCursor({ line: cursor.line + 2, ch: 2 });
}

class InsertCalloutPlugin extends obsidian.Plugin {
  async onload() {
    this.addCommand({
      id: "insert-memo-callout",
      name: "Insert memo callout",
      editorCallback: (editor) => insertCallout(editor, "> [!memo]"),
    });

    this.addCommand({
      id: "insert-memo-callout-nt",
      name: "Insert memo callout (no title)",
      editorCallback: (editor) => insertCallout(editor, "> [!memo|nt]"),
    });

    this.addCommand({
      id: "insert-ai-generated-callout",
      name: "Insert ai-generated callout",
      editorCallback: (editor) => insertCallout(editor, "> [!ai-generated]"),
    });

    this.addCommand({
      id: "insert-question-callout",
      name: "Insert question callout",
      editorCallback: (editor) => insertCallout(editor, "> [!question]"),
    });
  }
}

module.exports = InsertCalloutPlugin;
