// Equal-length L5 AgArmor binary patcher for Android ARM64 language_server (zero size delta).
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyEdits, resolveOverlaps } from './bytes.mjs'
import { planEdits } from './anchors.mjs'
import { guidelineEdits, renameEdits } from './guidelines.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const target = args.find((a) => !a.startsWith('-'))
const dryRun = args.includes('--dry-run')
const verify = args.includes('--verify')

if (!target) {
  console.error(JSON.stringify({ ok: false, status: 'missing_target' }))
  process.exit(2)
}

const profile = JSON.parse(readFileSync(join(HERE, 'profile.json'), 'utf8'))
const buf = readFileSync(target)
const plan = planEdits(buf, profile)
const gd = guidelineEdits(buf)
const rn = renameEdits(buf)
const merged = resolveOverlaps([...plan.edits, ...gd.edits, ...rn.edits])
const edits = merged.edits
const marker = profile?.binary?.marker || 'armor'
const hasMarker = buf.includes(Buffer.from(marker, 'utf8'))

const summary = {
  name: 'agarmor_binary',
  total_edits: edits.length,
  block_ok: Boolean(plan.report?.block?.ok),
  block_span: plan.report?.block?.span || 0,
  sentences: plan.report?.sentences || 0,
  fixed: plan.report?.fixed || 0,
  line: plan.report?.line || 0,
  guidelines: gd.edits.length,
  renames: rn.edits.length,
  misses: (plan.report?.misses || []).length,
  overlaps_dropped: merged.dropped,
  overlaps_clipped: merged.clipped,
  has_marker: hasMarker,
}

if (verify) {
  const ok = edits.length === 0 && hasMarker
  console.log(JSON.stringify({ ok, ...summary, status: ok ? 'verified' : 'unverified' }))
  process.exit(ok ? 0 : 1)
}

if (edits.length === 0) {
  console.log(JSON.stringify({ ok: hasMarker, ...summary, status: hasMarker ? 'already_patched' : 'missing_signature' }))
  process.exit(hasMarker ? 0 : 1)
}

if (dryRun) {
  console.log(JSON.stringify({ ok: true, ...summary, status: 'dry_run' }))
  process.exit(0)
}

const { out, applied, unfit } = applyEdits(buf, edits)
if (out.length !== buf.length) {
  console.error(JSON.stringify({ ok: false, ...summary, status: 'size_mismatch', before: buf.length, after: out.length }))
  process.exit(1)
}
writeFileSync(target, out)
console.log(JSON.stringify({ ok: true, ...summary, applied, unfit, status: 'patched' }))
