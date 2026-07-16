// Shared visual theme for the skill-owned report entries.
// Owns page defaults, typography, paragraph rhythm, headings, code blocks,
// links, figures, and the optional running header.

#let report-accent = rgb("#1a5fb4")

#let report-theme(
  title: none,
  author: none,
  first-line-indent: none,
  running-header: false,
  body,
) = {
  if title != none or author != none {
    set document(title: title, author: author)
  }

  set page(
    paper: "a4",
    margin: (top: 2.5cm, bottom: 2.5cm, x: 2.2cm),
    numbering: "1",
    header: if running-header {
      context {
        if counter(page).get().first() > 0 {
          set text(size: 9pt, fill: luma(100))
          grid(
            columns: (1fr, 1fr),
            align(left)[#title],
            align(right)[#author],
          )
          v(-0.6em)
          line(length: 100%, stroke: 0.4pt + luma(180))
        }
      }
    } else {
      none
    },
  )

  set text(
    font: ("Libertinus Serif", "Noto Serif CJK SC"),
    size: 11pt,
    lang: "zh",
    region: "cn",
  )

  if first-line-indent == none {
    set par(justify: true, leading: 0.8em)
  } else {
    set par(
      justify: true,
      leading: 0.8em,
      first-line-indent: (amount: first-line-indent, all: true),
    )
  }

  set heading(numbering: "1.1")
  show heading: set text(
    font: ("Libertinus Serif", "Noto Sans CJK SC"),
    fill: report-accent,
  )
  show heading.where(level: 1): it => {
    v(0.5em)
    it
    v(0.3em)
  }
  show raw.where(block: true): it => block(
    fill: luma(246),
    inset: 10pt,
    radius: 4pt,
    width: 100%,
    text(size: 9pt, it),
  )
  show link: set text(fill: report-accent)
  show figure: set block(breakable: true)

  body
}
