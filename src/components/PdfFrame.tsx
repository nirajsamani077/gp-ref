import { BROKEN_DOCS } from '../data/brokenDocs'

// Set only for a preview hosted away from the PDFs. Documents then open on the
// site that holds them, because they can't be framed from another address.
const PDF_ORIGIN = import.meta.env.VITE_PDF_ORIGIN ?? ''

export function pdfHref(url: string, page?: number): string {
  return `${PDF_ORIGIN}${url}${page && page > 1 ? `#page=${page}` : ''}`
}

const wrap: React.CSSProperties = {
  flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
  gap: 14, padding: 24, textAlign: 'center', background: '#f7f9fb', color: '#334155', fontSize: 15, lineHeight: 1.5,
}

export default function PdfFrame({ url, title, page }: { url: string; title: string; page?: number }) {
  if (BROKEN_DOCS.has(url)) {
    return (
      <div role="alert" style={wrap}>
        <strong style={{ fontSize: 18, color: '#9b2c2c' }}>This form is missing</strong>
        <span style={{ maxWidth: 420 }}>The file stored for “{title}” is empty, so there is nothing to open. Get the current version from EMIS or the trust.</span>
      </div>
    )
  }
  if (PDF_ORIGIN) {
    return (
      <div style={wrap}>
        <strong style={{ fontSize: 18, color: '#1a365d' }}>{title}</strong>
        <a href={pdfHref(url, page)} target="_blank" rel="noopener noreferrer" style={{
          background: '#1a365d', color: '#fff', borderRadius: 10, padding: '12px 20px', fontWeight: 700, textDecoration: 'none',
        }}>Open the PDF{page ? ` at page ${page}` : ''}</a>
        <span style={{ fontSize: 13, color: '#64748b' }}>Test version: documents open in a new tab. In the finished site they open here.</span>
      </div>
    )
  }
  return <iframe key={pdfHref(url, page)} src={pdfHref(url, page)} style={{ flex: 1, border: 'none', width: '100%' }} title={title} />
}
