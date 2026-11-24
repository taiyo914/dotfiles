import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defaultComplexModificationsParameters } from 'karabiner.ts'

// karabiner.json を、Karabiner の設定画面が保存するときとまったく同じ文字列にする。
// 形が違うと、設定画面で何かを変えたときに Karabiner がファイル全体を書き直し、中身が同じでも git に大きな差分が出るため

type Config = {
  profiles: { complex_modifications?: { parameters?: Record<string, unknown> } }[]
}

const karabinerCli = '/Library/Application Support/org.pqrs/Karabiner-Elements/bin/karabiner_cli'

// Karabiner が保存するときと同じ形の JSON 文字列を作る
export function formatLikeKarabiner(config: Config): string {
  const copy: Config = JSON.parse(JSON.stringify(config))
  removeDefaultParameters(copy)
  return formatWithKarabinerCli(JSON.stringify(copy, sortKeys))
}

// 初期値と同じ parameters を消す。Karabiner は保存するときに、初期値と同じ設定を書かないため
function removeDefaultParameters(config: Config) {
  for (const profile of config.profiles) {
    const parameters = profile.complex_modifications?.parameters
    if (!parameters) continue
    for (const [key, value] of Object.entries(defaultComplexModificationsParameters)) {
      if (parameters[key] === value) delete parameters[key]
    }
    if (Object.keys(parameters).length === 0) delete profile.complex_modifications!.parameters
  }
}

// オブジェクトのキーをアルファベット順に並べる。Karabiner は保存するときに並べ替えるが、karabiner_cli --format-json は並べ替えないため
function sortKeys(_key: string, value: unknown) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return value
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
}

// karabiner_cli --format-json で、インデントと改行を Karabiner と同じにする。このコマンドはファイルしか受け取らないので、一時ファイルを使う
function formatWithKarabinerCli(json: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'karabiner-format-'))
  const file = join(dir, 'karabiner.json')
  try {
    writeFileSync(file, json)
    execFileSync(karabinerCli, ['--format-json', file, '--silent'])
    return readFileSync(file, 'utf8')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
