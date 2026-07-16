# Paragraph and Section Rhythm

Read this reference only for the skill-owned native report, an agent-owned multi-paragraph component, an explicit rhythm restyle, or diagnosis of an agent-owned rhythm problem. Do not apply these profiles to venue templates, slides, résumés, invoices, cards, dense reference sheets, captions, tables, lists, or package internals unless the user requests a redesign and the relevant public style API has been checked.

## Authority and built-in defaults

Apply style authority in this order: user, publication, legal, or brand constraints; selected-template global styles; imported-package public parameters and component styles; skill- or agent-owned theme; then the generic profiles below. Preserve template- and package-owned `par`, `heading`, `page`, and `block` rules by default.

| Layer | Current paragraph responsibility |
|---|---|
| `assets/report-theme.typ` | Implements `justify: true` and `leading: 0.8em`; accepts optional `first-line-indent`. |
| `assets/report-entry.typ` | Passes `first-line-indent: 2em` for native continuous prose and clears it locally on the title page. |
| `assets/markdown-entry.typ` | Passes no first-line indent, preserving Markdown block separation. |

These are skill-owned defaults, not rules for Universe templates or existing Typst projects.

## Starting profiles

Use these only as first-compile starting points for 10–12 pt, single-column, multi-paragraph prose whose style is owned by the agent.

| Profile | First-line indent | Paragraph spacing | Section spacing | Suitable use |
|---|---:|---:|---:|---|
| Traditional | about `2em` | `0–0.35em` | about `1.0–1.5em` | Formal or print-like continuous prose. |
| Modern | `0` | about `0.8–1.2em` | about `1.4–1.8em` | Business reports and technical explanations. |
| Compact | `0–1em` | about `0.35–0.65em` | about `1.0–1.4em` | Dense but scannable information. |

Do not combine a strong first-line indent with a large paragraph gap without a deliberate visual reason. When removing indentation, retain enough `par.spacing` to distinguish adjacent paragraphs.

## Apply and verify

Prefer a local `#set par(...)` inside the agent-owned component over a document-wide override. When a package owns the component, use its documented public parameters instead of injecting the report profile into package internals.

After changing paragraph or section rhythm, render and inspect at least one dense body page. Confirm that paragraph boundaries remain visible, section changes are stronger than paragraph changes, spacing creates neither fragmentation nor a text wall, template- and package-owned spacing remains intact, and mixed CJK/Latin typography remains stable.
