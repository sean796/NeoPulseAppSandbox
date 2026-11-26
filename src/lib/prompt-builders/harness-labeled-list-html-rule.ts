/** Harness / WordPress HTML: natural list items; sentence-case labels only when genuinely helpful. */
export const HARNESS_LABELED_LIST_HTML_RULE = `**LIST FORMATTING (HTML ONLY — NATURAL PROSE)**:
- In body sections, write natural, plain-sentence bullet items (<ul><li>...</li></ul>) or numbered steps (<ol><li>...</li></ol>). Do NOT force bold lead-in labels on every bullet list.
- When a short lead-in label genuinely helps scannability, use **sentence case** inside <strong>…</strong> followed by a colon (e.g. <li><strong>Warped or curled edges:</strong> Prolonged sunlight bends vinyl vanes out of alignment.</li> — NEVER Title Case like <strong>Warped Or Curled Edges:</strong>).
- Forbidden in published HTML: raw ** markdown bold, markdown - bullets, or markdown 1. lists.`;
