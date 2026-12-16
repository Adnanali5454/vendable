import { Fragment } from "react"

/**
 * Renders a product description written in a small, safe subset of Markdown:
 * blank-line paragraphs, "## " headings, "- " bullet lists, **bold** and [links](https://...).
 * No HTML is ever injected, so a description cannot run script in a buyer's browser.
 */
export function RichText({ text }: { text: string }) {
  const blocks = text.replace(/\r\n/g, "\n").split(/\n{2,}/).map((b) => b.trim()).filter(Boolean)
  return (
    <div className="space-y-4 leading-relaxed text-foreground/85">
      {blocks.map((block, i) => {
        const lines = block.split("\n")
        if (lines.every((l) => /^[-*] /.test(l))) {
          return (
            <ul key={i} className="list-disc space-y-1 pl-5">
              {lines.map((l, j) => <li key={j}><Inline text={l.slice(2)} /></li>)}
            </ul>
          )
        }
        if (/^#{2,3} /.test(block)) return <h2 key={i} className="pt-2 text-lg font-semibold text-foreground">{block.replace(/^#{2,3} /, "")}</h2>
        return <p key={i}>{lines.map((l, j) => <Fragment key={j}>{j > 0 && <br />}<Inline text={l} /></Fragment>)}</p>
      })}
    </div>
  )
}

const TOKEN = /(\*\*[^*]+\*\*|\[[^\]]+\]\((https?:\/\/[^)\s]+)\))/g

function Inline({ text }: { text: string }) {
  const parts: React.ReactNode[] = []
  let last = 0
  for (const m of text.matchAll(TOKEN)) {
    if (m.index! > last) parts.push(text.slice(last, m.index))
    const tok = m[0]
    if (tok.startsWith("**")) parts.push(<strong key={m.index} className="font-semibold text-foreground">{tok.slice(2, -2)}</strong>)
    else {
      const label = tok.slice(1, tok.indexOf("]("))
      parts.push(<a key={m.index} href={m[2]} className="font-medium text-primary underline underline-offset-4" rel="noopener noreferrer nofollow" target="_blank">{label}</a>)
    }
    last = m.index! + tok.length
  }
  if (last < text.length) parts.push(text.slice(last))
  return <>{parts}</>
}
