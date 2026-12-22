// perl-regex.js の検索結果が、本物の perl の検索結果と同じになるか確かめる。
// 使い方: node test/compare-with-perl.mjs

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const PERL_SCRIPT = String.raw`
use strict; use warnings; no warnings; use JSON::PP;
my @results;
for my $case (@{ decode_json(do { local $/; <STDIN> }) }) {
  my ($pattern, $text, $ignore_case) = @$case;
  $pattern =~ s{\\Q(.*?)(?:\\E|$)}{quotemeta($1)}gse;
  my $regex = eval { $ignore_case ? qr/$pattern/mi : qr/$pattern/m };
  if (!defined $regex) { push @results, "error"; next; }
  my @found;
  while ($text =~ /$regex/g) { push @found, substr($text, $-[0], $+[0] - $-[0]) if $+[0] > $-[0]; }
  push @results, \@found;
}
print encode_json(\@results);
`;

const TEXT = [
  "foo bar Foo BAR foobar foo_bar",
  "2026-12-22 and 2025-01-03, tel 03-1234-5678",
  "日本語の文章です。カタカナ、ひらがな、漢字 ＡＢＣ １２３",
  "aaa aab abab abcabc \"quoted\" 'single' f(x) = [a+b]*{c}",
  "key=value; key2 = value2\ttab\u3000全角 😀 emoji",
  "",
  "foo",
  "  indented $100.50 50% a.b a-b ^caret",
].join("\n");

const PATTERNS = [
  // 基本
  String.raw`foo`, String.raw`fo+`, String.raw`foo|bar`, String.raw`f.o`, String.raw`a{2}`, String.raw`a{2,}`,
  String.raw`a{1,2}b`, String.raw`a{,2}b`, String.raw`a{ 1, 2 }b`, String.raw`\{c}`, String.raw`o{x`, String.raw`".+?"`,
  // 行と単語の境目
  String.raw`^foo`, String.raw`foo$`, String.raw`^\s*\S+`, String.raw`\w+$`, String.raw`\Afoo`, String.raw`\w+\z`,
  String.raw`\w+\Z`, String.raw`\bfoo\b`, String.raw`\Bbar`, String.raw`foo\B`, String.raw`(?-m)^foo`, String.raw`(?-m)\w+$`,
  // 文字の種類
  String.raw`\d+`, String.raw`\D+`, String.raw`\w+`, String.raw`\W+`, String.raw`\s+`, String.raw`\h+`, String.raw`\H+`,
  String.raw`\v+`, String.raw`\N+`, String.raw`\R`, String.raw`(?a)\w+`, String.raw`(?a)\d+`, String.raw`(?a:\W+)`,
  String.raw`\p{Han}+`, String.raw`\p{Hiragana}+`, String.raw`\p{katakana}+`, String.raw`\p{Lu}+`, String.raw`\pL+`,
  String.raw`\PL+`, String.raw`\p{^L}+`, String.raw`\p{Script=Han}+`, String.raw`\p{IsUpper}+`, String.raw`\p{Alpha}+`,
  String.raw`\p{PosixDigit}+`, String.raw`\p{Uppercase_Letter}+`, String.raw`\p{gc=Nd}+`, String.raw`\p{Letter}+`,
  // [ ]
  String.raw`[a-c]+`, String.raw`[^a-z\s]+`, String.raw`[]a]+`, String.raw`[^]a]+`, String.raw`[\w.-]+`, String.raw`[a\-b]+`,
  String.raw`[+*(){}|&&~]+`, String.raw`[[:alpha:]]+`, String.raw`[[:^alpha:]]+`, String.raw`[[:punct:]]+`,
  String.raw`[[:upper:][:digit:]]+`, String.raw`[[:space:]]+`, String.raw`[[:xdigit:]]+`, String.raw`[\W_]+`, String.raw`[^\W_]+`,
  String.raw`[\x{3040}-\x{309f}]+`, String.raw`[ぁ-ん]+`, String.raw`[[:print:]]+`, String.raw`[[:graph:]]+`, String.raw`[$.]\d`,
  // 文字コードと \Q...\E
  String.raw`\x66oo`, String.raw`\x{65e5}`, String.raw`\x{1F600}`, String.raw`\N{U+65E5}`, String.raw`\t\w+`, String.raw`\Qf(x)\E`,
  String.raw`\Q[a+b]*\E.`, String.raw`\Qa.b`, String.raw`\$\d+`, String.raw`\146oo`, String.raw`\o{146}oo`, String.raw`😀.`,
  // グループと参照
  String.raw`(a)(b)\2?`, String.raw`(ab)\1`, String.raw`(\w+)\1`, String.raw`(?<c>["']).*?\k<c>`, String.raw`(?P<c>["']).*?(?P=c)`,
  String.raw`(?'c'["']).*?\k'c'`, String.raw`(ab)\g1`, String.raw`(ab)\g{1}`, String.raw`(ab)\g{-1}`, String.raw`(?<z>abc)\g{z}`,
  String.raw`(?|(a)b|(b)a)\1`, String.raw`(?:foo|bar)_?`, String.raw`(?n)(foo)(bar)`,
  // オプション
  String.raw`(?i)foo`, String.raw`(?-i)foo`, String.raw`f(?-i)oo|BAR`, String.raw`(?i:F)oo`, String.raw`(?s)foo$.^\s+`,
  String.raw`(?x) f o o # コメント`, String.raw`(?x) \d + - [ 0 ] \d`, String.raw`(?xx) [ a b ]+`, String.raw`foo(?#comment)bar`,
  String.raw`(?^:FOO)`, String.raw`((?i)FOO)BAR`,
  // 前後の条件
  String.raw`foo(?=bar)`, String.raw`foo(?!bar)`, String.raw`(?<=foo)bar`, String.raw`(?<!foo)bar`, String.raw`(?<=\$)\d+`,
  String.raw`key\d*\s*=\s*\K\w+`, String.raw`foo\Kbar`,
  // 後戻りしない繰り返し
  String.raw`a++b`, String.raw`a++ab`, String.raw`"[^"]*+"`, String.raw`(?>a+)b`, String.raw`(?>foo|foobar)bar`, String.raw`\w++\s`,
  String.raw`(?:a?+b)+`, String.raw`\d{2}+-`,
  // 間違った書き方
  String.raw`(foo`, String.raw`foo)`, String.raw`[a-`, String.raw`*foo`, String.raw`a**`, String.raw`[z-a]`, String.raw`(a)\3`,
  String.raw`\k<nothing>`, String.raw`(?<=a`, String.raw`foo\ `.trimEnd(),
];

// どちらの環境でも、1つの正規表現につき、大文字と小文字を区別する場合としない場合の両方を調べる
const cases = PATTERNS.flatMap((pattern) => [[pattern, TEXT, 0], [pattern, TEXT, 1]]);
const perlResults = JSON.parse(execFileSync("perl", ["-e", PERL_SCRIPT], { input: JSON.stringify(cases) }));

const source = readFileSync(new URL("../perl-regex.js", import.meta.url), "utf8");
const { compilePerlRegex, findMatches, PerlRegexError } = vm.runInThisContext(
  `(() => { ${source}\nreturn { compilePerlRegex, findMatches, PerlRegexError }; })()`
);

function searchWithExtension([pattern, text, ignoreCase]) {
  try {
    const regex = compilePerlRegex(pattern, { ignoreCase: Boolean(ignoreCase) });
    return Array.from(findMatches(regex, text), ({ start, end }) => text.slice(start, end));
  } catch (error) {
    if (error instanceof PerlRegexError) return "error";
    throw error;
  }
}

const differences = cases.flatMap((testCase, index) => {
  const actual = JSON.stringify(searchWithExtension(testCase));
  const expected = JSON.stringify(perlResults[index]);
  return actual === expected ? [] : [{ pattern: testCase[0], ignoreCase: testCase[2], expected, actual }];
});

for (const { pattern, ignoreCase, expected, actual } of differences) {
  console.log(`違う: ${pattern}${ignoreCase ? "（大文字と小文字を区別しない）" : ""}\n  perl    : ${expected}\n  拡張機能: ${actual}`);
}
console.log(`${cases.length} 件中 ${cases.length - differences.length} 件が perl と同じ結果`);
process.exitCode = differences.length > 0 ? 1 : 0;
