import { useEffect, useState } from 'react'
import { loadPdfIndex, searchPdfs } from '../lib/pdfSearch'
import type { PdfHit } from '../lib/pdfSearch'

export type PdfSearchState = { status: 'idle' | 'loading' | 'ready' | 'error'; hits: PdfHit[] }

/** Search inside the PDFs, loading the index the first time it is needed. */
export function usePdfSearch(query: string, kind?: 'referral' | 'form'): PdfSearchState {
  const [state, setState] = useState<PdfSearchState>({ status: 'idle', hits: [] })
  useEffect(() => {
    const q = query.trim()
    let live = true
    const t = setTimeout(() => {
      if (q.length < 3) { setState({ status: 'idle', hits: [] }); return }
      setState(s => (s.status === 'ready' ? s : { status: 'loading', hits: [] }))
      loadPdfIndex().then(
        () => { if (live) setState({ status: 'ready', hits: searchPdfs(q, kind) }) },
        () => { if (live) setState({ status: 'error', hits: [] }) },
      )
    }, q.length < 3 ? 0 : 140)
    return () => { live = false; clearTimeout(t) }
  }, [query, kind])
  return state
}

export function PdfHitRow({ hit, onOpen, active, onHover }: {
  hit: PdfHit; onOpen: () => void; active?: boolean; onHover?: () => void
}) {
  return (
    <button onClick={onOpen} onMouseEnter={onHover} style={{
      width: '100%', display: 'block', textAlign: 'left', border: 'none', cursor: 'pointer',
      borderBottom: '1px solid #edf2f7', padding: '10px 16px', fontFamily: 'inherit',
      background: active ? '#eef4fb' : '#fff',
    }}>
      <span style={{ display: 'flex', gap: 10, alignItems: 'baseline' }}>
        <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 600, color: '#1e293b' }}>{hit.title}</span>
        <span style={{ flexShrink: 0, fontSize: 12, fontWeight: 700, color: '#2b6cb0' }}>Page {hit.page}</span>
      </span>
      <span style={{ display: 'block', fontSize: 11.5, color: '#64748b', margin: '1px 0 4px' }}>
        {hit.detail}
        {hit.otherPages.length > 0 && ` · also p. ${hit.otherPages.slice(0, 4).join(', ')}${hit.otherPages.length > 4 ? '…' : ''}`}
        {hit.scanned && ' · read from a scan, check the original'}
        {!hit.samePage && ' · words are on different pages'}
      </span>
      <span style={{ display: 'block', fontSize: 12.5, lineHeight: 1.45, color: '#475569', overflowWrap: 'anywhere' }}>
        {hit.before}<mark style={{ background: '#fde68a', color: '#1e293b', borderRadius: 3, padding: '0 2px' }}>{hit.match}</mark>{hit.after}
      </span>
    </button>
  )
}
