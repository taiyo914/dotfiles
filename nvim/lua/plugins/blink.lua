return {
  {
    "saghen/blink.cmp",
    opts = {
      sources = {
        providers = {
          buffer = {
            -- 日本語を含む候補は出さない。日本語を入力したあとに Enter で改行しようとして、候補が入力されてしまうのを防ぐため
            transform_items = function(_, items)
              return vim.tbl_filter(function(item)
                return not item.label:find("[\128-\255]")
              end, items)
            end,
          },
        },
      },
    },
  },
}
