return {
  {
    "saghen/blink.cmp",
    opts = {
      -- 補完の候補が出ても、最初から1つ目を選んだ状態にしない。Enter を押したときに候補が入らず、そのまま改行されるようにするため
      completion = {
        list = { selection = { preselect = false } },
      },
    },
  },
}
