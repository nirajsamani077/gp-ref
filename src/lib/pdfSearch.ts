// Full-text search inside the PDF library.
// The text is prepared offline by scripts/build_pdf_index.py and loaded only
// when someone first searches. Everything runs in the browser: no AI, and no
// search term leaves the device.
import { FORMS } from '../data/forms'
import { SHARED_CARE } from '../data/sharedCare'
import { EXTRA_DOCS } from '../data/extraDocs'
import { REFERRAL_FORMS } from '../data/referralForms'

interface IndexedDoc { u: string; h: string; p: string[]; s?: 1 }

interface Entry {
  id: string
  kind: 'referral' | 'form'
  title: string
  detail: string
  url: string
  hash: string
  scanned: boolean
  local: boolean      // local form, UHDB or practice document
  titleLow: string
  pages: string[]
  low: string[]
}

export interface PdfHit {
  id: string
  kind: 'referral' | 'form'
  title: string
  detail: string
  url: string
  page: number        // best matching page, counted from 1
  pageCount: number
  otherPages: number[]
  before: string
  match: string
  after: string
  scanned: boolean
  samePage: boolean   // every search word is on this page
}

const SOURCE: Record<string, string> = { uhdb: 'UHDB shared care', darwin: 'Darwin practice' }

let entries: Entry[] | null = null
let loading: Promise<void> | null = null

export function loadPdfIndex(): Promise<void> {
  if (entries) return Promise.resolve()
  loading ??= fetch(`${import.meta.env.BASE_URL}pdf-index.json`)
    .then(r => {
      if (!r.ok) throw new Error(`PDF index: ${r.status}`)
      return r.json() as Promise<IndexedDoc[]>
    })
    .then(docs => {
      const byUrl = new Map(docs.map(d => [d.u, d]))
      const out: Entry[] = []
      const add = (id: string, kind: Entry['kind'], title: string, detail: string, url: string, local: boolean) => {
        const d = byUrl.get(url)
        if (!d || d.p.length === 0) return
        out.push({
          id, kind, title, detail, url, hash: d.h, scanned: d.s === 1, local,
          titleLow: title.toLowerCase(), pages: d.p, low: d.p.map(p => p.toLowerCase()),
        })
      }
      for (const f of REFERRAL_FORMS) add(f.id, 'referral', f.title, [f.category, f.trust ?? f.provider].filter(Boolean).join(' · '), f.url, true)
      for (const f of [...FORMS, ...SHARED_CARE, ...EXTRA_DOCS]) {
        add(f.id, 'form', f.title, [f.category, f.source && SOURCE[f.source]].filter(Boolean).join(' · '), f.url, !!f.source)
      }
      entries = out
    })
    .catch(e => { loading = null; throw e })
  return loading
}

// The same thing written different ways in different documents.
const SAME: string[][] = [
  ['2ww', 'two week wait', '2 week wait', '2-week wait', 'urgent suspected cancer'],
  ['ca125', 'ca 125', 'ca-125'],
  ['qfit', 'fit', 'faecal immunochemical'],
  ['bnp', 'nt-probnp', 'ntprobnp', 'nt probnp'],
  ['hba1c', 'hba1c', 'hb a1c'],
  ['physio', 'physiotherapy'],
  ['anaemia', 'anemia'],
  ['ecg', 'electrocardiogram'],
  ['dexa', 'dxa'],
  ['doac', 'noac'],
]

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Matches from the start of a word, so "psa" finds PSA but not "relapsable". */
function matcher(term: string): RegExp {
  const forms = SAME.find(g => g.includes(term)) ?? [term]
  // Very short words must match whole, or "fit" would find "fitness".
  const body = forms.map(f => esc(f).replace(/ /g, '\\s+') + (f.length <= 3 ? '(?![a-z0-9])' : '')).join('|')
  return new RegExp(`(?<![a-z0-9])(?:${body})`, 'g')
}

/** Words to look for. "Quoted words" are kept together as a phrase. */
export function parseQuery(q: string): string[] {
  const out: string[] = []
  const rest = q.toLowerCase().replace(/["“”]([^"“”]+)["“”]/g, (_, p: string) => { out.push(p.trim()); return ' ' })
  for (const w of rest.replace(/["“”]/g, ' ').split(/[\s,;]+/)) {
    if (w.length >= 2 && !['of', 'to', 'in', 'on', 'or', 'an', 'is', 'and', 'the', 'for', 'with'].includes(w)) out.push(w)
  }
  return [...new Set(out)].filter(Boolean)
}

export function searchPdfs(query: string, kind?: 'referral' | 'form'): PdfHit[] {
  const terms = parseQuery(query)
  if (!entries || terms.length === 0 || terms.every(t => t.length < 3)) return []
  const res = terms.map(matcher)
  const found: Array<{ hit: PdfHit; score: number; hash: string }> = []

  for (const e of entries) {
    if (kind && e.kind !== kind) continue
    const counts = e.low.map(p => res.map(r => {
      r.lastIndex = 0
      let n = 0
      while (n < 12 && r.exec(p)) n++
      return n
    }))
    if (!terms.every((_, i) => counts.some(c => c[i] > 0))) continue

    let best = 0, bestScore = -1
    const good: number[] = []
    counts.forEach((c, i) => {
      const covered = c.filter(Boolean).length
      if (covered === 0) return
      const s = covered * 100 + c.reduce((a, n) => a + Math.min(n, 8), 0)
      if (covered === terms.length) good.push(i + 1)
      if (s > bestScore) { bestScore = s; best = i }
    })
    const samePage = good.length > 0
    const inTitle = res.filter(r => { r.lastIndex = 0; return r.test(e.titleLow) }).length
    const total = counts.flat().reduce((a, n) => a + n, 0)
    const score = (samePage ? 1000 : 0) + (e.local ? 200 : 0) + inTitle * 300 + Math.min(total, 40) * 5 + Math.min(good.length, 5) * 20 - Math.min(e.pages.length, 40)

    // Snippet round the first match on the best page
    const text = e.pages[best]
    let at = -1, len = 0
    for (const r of res) {
      r.lastIndex = 0
      const m = r.exec(e.low[best])
      if (m && (at < 0 || m.index < at)) { at = m.index; len = m[0].length }
    }
    const from = Math.max(0, at - 60), to = Math.min(text.length, at + len + 90)
    found.push({
      score, hash: e.hash,
      hit: {
        id: e.id, kind: e.kind, title: e.title, detail: e.detail, url: e.url,
        page: best + 1, pageCount: e.pages.length,
        otherPages: good.filter(p => p !== best + 1),
        before: (from > 0 ? '…' : '') + text.slice(from, at),
        match: text.slice(at, at + len),
        after: text.slice(at + len, to) + (to < text.length ? '…' : ''),
        scanned: e.scanned, samePage,
      },
    })
  }

  // The library holds some exact copies: show each document once.
  const seen = new Set<string>()
  return found
    .sort((a, b) => b.score - a.score || a.hit.title.localeCompare(b.hit.title))
    .filter(f => !seen.has(f.hash) && seen.add(f.hash))
    .map(f => f.hit)
}
