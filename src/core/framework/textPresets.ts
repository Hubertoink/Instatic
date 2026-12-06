import type { TextPreset, TextPresetTag } from '@core/framework-schema'
import type { SiteDocument, StyleRule } from '@core/page-tree'

export const STANDARD_TEXT_PRESETS: TextPreset[] = [
  { id: 'paragraph', label: 'Paragraph', tag: 'p' },
  { id: 'heading-2', label: 'Heading 2', tag: 'h2' },
  { id: 'heading-3', label: 'Heading 3', tag: 'h3' },
  { id: 'heading-4', label: 'Heading 4', tag: 'h4' },
  { id: 'quote', label: 'Quote', tag: 'blockquote' },
  { id: 'lead', label: 'Lead', tag: 'p' },
  { id: 'caption', label: 'Caption', tag: 'figcaption' },
]

export function textPresets(overrides: TextPreset[] = []): TextPreset[] {
  const presets = new Map(STANDARD_TEXT_PRESETS.map(p => [p.id, p]))
  for (const p of overrides) presets.set(p.id, p)
  return [...presets.values()]
}

export function nativePresetId(tag: TextPresetTag): string | undefined {
  return STANDARD_TEXT_PRESETS.find(p => p.tag === tag && p.id !== 'caption')?.id
}

export function presetSelector(preset: TextPreset): string {
  const region = '[data-instatic-content-region]'
  if (preset.id === 'caption') return `${region} figcaption, ${region} .instatic-text-caption`
  if (nativePresetId(preset.tag) === preset.id) return `${region} > ${preset.tag}`
  return `${region} .instatic-text-${preset.id}`
}

// Reuse a template's existing outlet rule when it is unambiguous. The editor and
// publisher then keep sharing that rule, including any breakpoint overrides.
export function presetRule(site: SiteDocument, preset: TextPreset): StyleRule | undefined {
  if (preset.ruleId && site.styleRules[preset.ruleId]) return site.styleRules[preset.ruleId]
  const rules = Object.values(site.styleRules)
  const exact = rules.find(r => r.selector === presetSelector(preset))
  if (exact || (preset.id !== 'caption' && nativePresetId(preset.tag) !== preset.id)) return exact
  const selectors = new Set<string>()
  for (const page of site.pages) {
    for (const node of Object.values(page.nodes)) {
      if (node.moduleId !== 'base.outlet') continue
      for (const id of node.classIds) {
        const scope = site.styleRules[id]?.selector
        if (scope) {
          selectors.add(`${scope} > ${preset.tag}`)
          selectors.add(`${scope} ${preset.tag}`)
        }
      }
    }
  }
  const matches = rules.filter(rule => selectors.has(rule.selector))
  return matches.length === 1 ? matches[0] : undefined
}
