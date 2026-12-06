;; extends

; treesitter-context で、try / catch / finally のブロックの中にいるときも、その先頭の行を画面の上に固定する
(try_statement
  body: (_
    (_) @context.end)) @context

(catch_clause
  body: (_
    (_) @context.end)) @context

(finally_clause
  body: (_
    (_) @context.end)) @context
