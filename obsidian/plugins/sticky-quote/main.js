const obsidian = require("obsidian");
const { keymap } = require("@codemirror/view");
const { Prec } = require("@codemirror/state");

// 引用の最後の行で Enter を何回続けて押すと、引用ブロックから抜けるか
const ENTER_COUNT_TO_EXIT = 3;

function getQuotePrefix(text) {
  const match = text.match(/^(\s*(?:>\s*)+)/);
  return match ? match[1] : null;
}

function isEmptyQuoteLine(text) {
  const prefix = getQuotePrefix(text);
  if (!prefix) return false;
  return text.slice(prefix.length).trim() === "";
}

class StickyQuotePlugin extends obsidian.Plugin {
  async onload() {
    this.registerEditorExtension(
      Prec.highest(
        keymap.of([
          {
            key: "Enter",
            run: (view) => {
              const state = view.state;
              const sel = state.selection;
              if (sel.ranges.length !== 1 || !sel.main.empty) return false;

              const currentLine = state.doc.lineAt(sel.main.head);
              if (!isEmptyQuoteLine(currentLine.text)) return false;

              let firstEmptyLine = currentLine;
              let emptyLineCount = 1;
              while (emptyLineCount < ENTER_COUNT_TO_EXIT - 1 && firstEmptyLine.number > 1) {
                const prevLine = state.doc.line(firstEmptyLine.number - 1);
                if (!isEmptyQuoteLine(prevLine.text)) break;
                firstEmptyLine = prevLine;
                emptyLineCount++;
              }

              const isMiddleOfQuote =
                currentLine.number < state.doc.lines &&
                getQuotePrefix(state.doc.line(currentLine.number + 1).text) !== null;

              // 最後の Enter では、それまでに増えた空の引用行を消して引用から抜ける。
              // 引用の途中で抜けると引用が2つに分かれるので、途中では抜けない
              if (!isMiddleOfQuote && emptyLineCount === ENTER_COUNT_TO_EXIT - 1) {
                view.dispatch({
                  changes: {
                    from: firstEmptyLine.from,
                    to: currentLine.to,
                    insert: "",
                  },
                  selection: { anchor: firstEmptyLine.from },
                });
                return true;
              }

              // 抜けないときは、引用の中に空の行を増やす
              let prefix = getQuotePrefix(currentLine.text) || "> ";
              if (!prefix.endsWith(" ")) prefix += " ";
              const insert = "\n" + prefix;
              const insertPos = currentLine.to;
              view.dispatch({
                changes: { from: insertPos, to: insertPos, insert },
                selection: { anchor: insertPos + insert.length },
              });
              return true;
            },
          },
        ])
      )
    );
  }
}

module.exports = StickyQuotePlugin;
