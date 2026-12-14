/**
 * Legend labels say the unit once.
 *
 * A legend template such as "{{rate}} per 100,000 residents" or "{{pct}}% of adults" is split
 * into what stays on each number and a caption shown once under the scale:
 *   - Symbols stay on the number: a leading "$" and a trailing "%" ("$15,272", "0.79%").
 *   - The remaining words become the caption ("per 100,000 residents").
 *   - A caption that starts with "of" reads "Share of adults" rather than a bare "of adults".
 * An indicator can set its own wording with `legend.caption` (or `legend["secondary-caption"]`
 * for a point legend's color scale); an empty string hides the caption (e.g. when the title
 * already says it).
 */
export interface LegendUnitParts {
  /** Symbol written before each number, e.g. "$". */
  prefix: string
  /** Symbol written after each number, e.g. "%". */
  suffix: string
  /** Unit said once under the scale; empty when there is nothing to add. */
  caption: string
}

export function splitLegendTemplate(
  template: string | undefined,
  column: string | undefined,
  captionOverride?: string,
): LegendUnitParts {
  const hasOverride = typeof captionOverride === 'string'
  const override = hasOverride ? captionOverride.trim() : ''
  if (!template || !column) return { prefix: '', suffix: '', caption: override }

  const token = `{{${column}}}`
  const at = template.indexOf(token)
  if (at < 0) return { prefix: '', suffix: '', caption: hasOverride ? override : template.trim() }

  const before = template.slice(0, at)
  const after = template.slice(at + token.length)
  const prefixMatch = before.match(/[$€£]\s*$/)
  const prefix = prefixMatch ? prefixMatch[0].trim() : ''
  const suffix = after.startsWith('%') ? '%' : ''

  let caption = `${before.slice(0, before.length - (prefixMatch?.[0].length ?? 0))} ${after.slice(suffix.length)}`
    .replace(/\s+/g, ' ')
    .trim()
  if (/^of\s/i.test(caption)) caption = `Share ${caption}`

  return { prefix, suffix, caption: hasOverride ? override : caption }
}

/** A number as it appears at the end of the scale, with its symbols. */
export function legendValue(parts: LegendUnitParts, valueText: string): string {
  return `${parts.prefix}${valueText}${parts.suffix}`
}

/** The full phrase ("200 per 100,000 residents"), for screen-reader labels. */
export function legendFullText(parts: LegendUnitParts, valueText: string): string {
  const value = legendValue(parts, valueText)
  if (!parts.caption) return value
  return `${value} ${parts.caption.replace(/^Share of /, 'of ')}`
}
