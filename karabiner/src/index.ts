import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { complexModifications } from 'karabiner.ts'
import { formatLikeKarabiner } from './karabiner-format.ts'
import { pipe } from './pipe.ts'
import { appleKeyboardsSimpleModifications } from './apple-keyboards-layout.ts'
import { stages } from './stages.ts'

type Device = { identifiers: Record<string, unknown>; simple_modifications?: unknown[] }

// devices の identifiers が同じキーボードを指しているか。キーの順番は比べない
function sameIdentifiers(a: Record<string, unknown>, b: Record<string, unknown>) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  return [...keys].every((key) => a[key] === b[key])
}

// karabiner.json の Default profile のルールと、キーボードごとの simple modifications を書き換える。npm run dry-run のときは書き込まずに表示する
// karabiner.ts の writeToProfile() は Node.js で直接実行すると require がなくて動かないため、自分で書き込む
const configPath = fileURLToPath(new URL('../karabiner.json', import.meta.url))
const config = JSON.parse(readFileSync(configPath, 'utf8'))
const profile = config.profiles.find((p: { name: string }) => p.name === 'Default profile')
profile.complex_modifications = complexModifications(pipe(...stages))
profile.devices ??= []
for (const { identifiers, simple_modifications } of appleKeyboardsSimpleModifications) {
  let device = profile.devices.find((d: Device) => sameIdentifiers(d.identifiers, identifiers))
  if (!device) {
    device = { identifiers }
    profile.devices.push(device)
  }
  device.simple_modifications = simple_modifications
}
const json = formatLikeKarabiner(config)
if (process.argv.includes('--dry-run')) {
  process.stdout.write(json)
} else {
  writeFileSync(configPath, json)
  console.log(`✓ ${configPath} を更新しました`)
}
