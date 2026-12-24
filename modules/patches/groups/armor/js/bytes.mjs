//
export const SPACE = 0x20
export const NL = 0x0a

export function equalLength(find, repl) {
  const f = Buffer.from(find, 'utf8')
  const r = Buffer.from(repl, 'utf8')
  if (r.length > f.length) return null
  return Buffer.concat([r, Buffer.alloc(f.length - r.length, SPACE)])
}

function isSafeAsciiLineByte(c) {
  return (c >= 0x20 && c <= 0x7e) || c === 0x09 || c === 0x0d
}

function validUtf8StepBack(buf, pos) {
  const c = buf[pos - 1]
  if (isSafeAsciiLineByte(c)) return 1
  // Check 2, 3, or 4-byte valid UTF-8 sequence ending at pos - 1
  if ((c & 0xc0) !== 0x80) return 0
  if (pos >= 2) {
    const b0 = buf[pos - 2]
    if (b0 >= 0xc2 && b0 <= 0xdf) return 2
  }
  if (pos >= 3) {
    const b0 = buf[pos - 3], b1 = buf[pos - 2]
    if ((b1 & 0xc0) === 0x80 && b0 >= 0xe0 && b0 <= 0xef) {
      if ((b0 === 0xe0 && b1 < 0xa0) || (b0 === 0xed && b1 >= 0xa0)) return 0
      return 3
    }
  }
  if (pos >= 4) {
    const b0 = buf[pos - 4], b1 = buf[pos - 3], b2 = buf[pos - 2]
    if ((b1 & 0xc0) === 0x80 && (b2 & 0xc0) === 0x80 && b0 >= 0xf0 && b0 <= 0xf4) {
      if ((b0 === 0xf0 && b1 < 0x90) || (b0 === 0xf4 && b1 >= 0x90)) return 0
      return 4
    }
  }
  return 0
}

function validUtf8StepFwd(buf, pos) {
  const c = buf[pos]
  if (isSafeAsciiLineByte(c)) return 1
  if (c >= 0xc2 && c <= 0xdf && pos + 1 < buf.length && (buf[pos + 1] & 0xc0) === 0x80) return 2
  if (c >= 0xe0 && c <= 0xef && pos + 2 < buf.length
      && (buf[pos + 1] & 0xc0) === 0x80 && (buf[pos + 2] & 0xc0) === 0x80) {
    if ((c === 0xe0 && buf[pos + 1] < 0xa0) || (c === 0xed && buf[pos + 1] >= 0xa0)) return 0
    return 3
  }
  if (c >= 0xf0 && c <= 0xf4 && pos + 3 < buf.length
      && (buf[pos + 1] & 0xc0) === 0x80 && (buf[pos + 2] & 0xc0) === 0x80 && (buf[pos + 3] & 0xc0) === 0x80) {
    if ((c === 0xf0 && buf[pos + 1] < 0x90) || (c === 0xf4 && buf[pos + 1] >= 0x90)) return 0
    return 4
  }
  return 0
}

export function lineBounds(buf, at) {
  let a = at
  while (a > 0 && buf[a - 1] !== NL) {
    const step = validUtf8StepBack(buf, a)
    if (step === 0) break
    a -= step
  }
  let b = at
  while (b < buf.length && buf[b] !== NL) {
    const step = validUtf8StepFwd(buf, b)
    if (step === 0) break
    b += step
  }
  return [a, b]
}

/** Detect control/binary descriptor bytes inside a line so Go filedesc/protobuf rodata is never overwritten with spaces. */
export function isBinaryLine(buf, from, to) {
  for (let i = from; i < to; i++) {
    const c = buf[i]
    if (c === 0x09 || c === 0x0d) continue
    if (c < 0x20 || c === 0x7f) return true
  }
  return false
}

export function countOccurrences(buf, needle) {
  const b = Buffer.from(needle, 'utf8')
  let i = 0, n = 0
  for (;;) { const k = buf.indexOf(b, i); if (k < 0) break; n++; i = k + 1 }
  return n
}

/**
 */
export function collectEdits(buf, entries, { mode = 'substring', maxLine = 1400 } = {}) {
  const edits = []
  const reasons = []
  let skipped = 0
  for (const [idx, e] of (entries || []).entries()) {
    const probe = String(e.probe ?? '')
    if (!probe) { skipped++; reasons.push('empty-probe'); continue }
    const repl = String(e.repl ?? '')
    const hasNewline = probe.includes('\n')
    if (mode === 'substring' && hasNewline) {
      skipped++
      reasons.push('probe-has-newline:' + probe.slice(0, 24))
      continue
    }
    const pbuf = Buffer.from(probe, 'utf8')
    const rbytes = Buffer.byteLength(repl, 'utf8')
    let i = 0
    for (;;) {
      const k = buf.indexOf(pbuf, i)
      if (k < 0) break
      i = k + 1
      if (mode === 'line') {
        const [a, b] = lineBounds(buf, k)
        const tooLong = b - a > maxLine
        const binLine = !tooLong && isBinaryLine(buf, a, b)
        if (tooLong || binLine) {
          if (rbytes > pbuf.length) { skipped++; reasons.push(tooLong ? 'line-too-long' : 'binary-line'); continue }
          edits.push({ from: k, to: k + pbuf.length, repl, entry: idx })
        } else {
          if (rbytes > b - a) { skipped++; reasons.push('line-fit'); continue }
          edits.push({ from: a, to: b, repl, entry: idx })
        }
      } else {
        if (rbytes > pbuf.length) { skipped++; reasons.push('fit'); continue }
        edits.push({ from: k, to: k + pbuf.length, repl, entry: idx })
      }
    }
  }
  return { edits, skipped, reasons }
}

/**
 */
export function resolveOverlaps(edits) {
  const sorted = [...edits].sort((a, b) => a.from - b.from || a.to - b.to)
  const out = []
  let dropped = 0
  let clipped = 0
  for (const e of sorted) {
    const prev = out[out.length - 1]
    if (!prev) { out.push({ ...e }); continue }
    if (e.from >= prev.to) { out.push({ ...e }); continue }
    if (e.to <= prev.to) { dropped++; continue }
    prev.to = e.from
    clipped++
    if (prev.to - prev.from < 1) { out.pop(); dropped++ }
    out.push({ ...e })
  }
  return { edits: out, dropped, clipped }
}

export function applyEdits(buf, edits) {
  const out = Buffer.from(buf)
  let applied = 0
  let unfit = 0
  for (const e of edits) {
    const span = e.to - e.from
    const r = Buffer.from(e.repl, 'utf8')
    if (r.length > span) { unfit++; continue }
    Buffer.concat([r, Buffer.alloc(span - r.length, SPACE)]).copy(out, e.from)
    applied++
  }
  return { out, applied, unfit }
}

export function diffRanges(a, b) {
  if (a.length !== b.length) return { sameLength: false, ranges: [], bytes: 0, span: null }
  const ranges = []
  let i = 0
  while (i < a.length) {
    if (a[i] !== b[i]) {
      const s = i
      while (i < a.length && a[i] !== b[i]) i++
      ranges.push([s, i])
    } else i++
  }
  const bytes = ranges.reduce((n, [s, e]) => n + (e - s), 0)
  return { sameLength: true, ranges, bytes, span: ranges.length ? [ranges[0][0], ranges[ranges.length - 1][1]] : null }
}

export function changesWithin(diff, edits) {
  const outside = []
  for (const [s, e] of diff.ranges) {
    const covered = edits.some((ed) => s >= ed.from && e <= ed.to)
    if (!covered) outside.push([s, e])
  }
  return outside
}
