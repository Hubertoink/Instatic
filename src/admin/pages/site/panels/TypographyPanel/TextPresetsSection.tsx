import { useState, type CSSProperties } from 'react'
import { nanoid } from 'nanoid'
import type { SiteDocument, StyleRule } from '@core/page-tree'
import type { TextPreset, TextPresetTag } from '@core/framework-schema'
import { generateFrameworkRootCss, generateFrameworkTypographyVariables, resolveFrameworkPreferences } from '@core/framework'
import { presetRule, textPresets } from '@core/framework/textPresets'
import { generateFontsCss } from '@core/fonts'
import { generateClassCSS } from '@core/publisher/classCss'
import { Button } from '@ui/components/Button'
import { Input } from '@ui/components/Input'
import { Select } from '@ui/components/Select'
import { FontFamilyControl } from '@site/property-controls/FontFamilyControl'
import { useEditorStore } from '@site/store/store'
import styles from './TextPresetsSection.module.css'

const properties = [
  ['fontSize', 'Font size'], ['fontWeight', 'Weight'], ['lineHeight', 'Line height'],
  ['marginTop', 'Space above'], ['marginBottom', 'Space below'],
] as const
const bases: TextPresetTag[] = ['p', 'h2', 'h3', 'h4']

export function TextPresetsSection() {
  const site = useEditorStore(s => s.site)
  const [selected, setSelected] = useState('paragraph')
  const [newPreset, setNewPreset] = useState<TextPreset | null>(null)
  if (!site) return null
  const presets = textPresets(site.settings.framework?.typography?.textPresets)
  const preset = newPreset ?? presets.find(p => p.id === selected) ?? presets[0]
  const rule = presetRule(site, preset)
  return <div className={styles.section}>
    <div className={styles.list}>
      {presets.map(p => <Button key={p.id} size="xs" variant="ghost" active={p.id === preset.id}
        onClick={() => { setSelected(p.id); setNewPreset(null) }}>
        {p.label} <small>{p.tag}</small>
      </Button>)}
    </div>
    <Button size="xs" variant="secondary" onClick={() => setNewPreset({
      id: 'custom-' + nanoid(12).toLowerCase().replace(/_/g, '-'), label: '', tag: 'p',
    })}>Add text preset</Button>
    <PresetForm key={preset.id + ':' + (rule?.updatedAt ?? '')} site={site} preset={preset} rule={rule}
      creating={!!newPreset} onSave={() => { setSelected(preset.id); setNewPreset(null) }} />
  </div>
}

function PresetForm({ site, preset, rule, creating, onSave }: {
  site: SiteDocument; preset: TextPreset; rule?: StyleRule; creating: boolean; onSave: () => void
}) {
  const save = useEditorStore(s => s.saveTextPreset)
  const [name, setName] = useState(preset.label)
  const [tag, setTag] = useState(preset.tag)
  const [patch, setPatch] = useState<Record<string, string>>({})
  const [mobile, setMobile] = useState(false)
  const value = (key: string) => patch[key] ?? String(rule?.styles[key] ?? '')
  const change = (key: string, val: string) => setPatch(p => ({ ...p, [key]: val }))
  const framework = site.settings.framework
  const steps = generateFrameworkTypographyVariables(framework?.typography, resolveFrameworkPreferences(framework?.preferences))
  const duplicate = textPresets(framework?.typography?.textPresets).some(p =>
    p.id !== preset.id && p.label.toLowerCase() === name.trim().toLowerCase())
  const sample: StyleRule = {
    id: 'sample', name: 'sample', kind: 'ambient', order: 0, createdAt: 0, updatedAt: 0, contextStyles: {},
    ...rule, selector: '.sample', styles: { ...rule?.styles, ...patch },
  }
  const previewCss = [
    generateFontsCss(site.settings.fonts), generateFrameworkRootCss(framework),
    ...site.files.filter(f => f.type === 'style' && site.runtime.styles?.[f.id]?.enabled)
      .flatMap(f => f.content?.match(/:root\s*\{[^{}]*\}/g) ?? []),
    generateClassCSS({ sample }, site.breakpoints, site.conditions),
  ].join('\n')
  // Put authored CSS in a text node in a sandboxed preview, never in the admin document.
  const frame = <iframe title="Text preset preview" sandbox="allow-same-origin" key={mobile ? 'mobile' : 'desktop'}
    className={styles.frame} style={{ '--preview-width': mobile ? '390px' : '1280px' } as CSSProperties}
    ref={el => {
      const doc = el?.contentDocument
      if (!doc?.body) return
      const sheet = doc.createElement('style')
      sheet.textContent = previewCss
      // Keep the sample in view while the iframe evaluates the chosen viewport's media queries.
      doc.body.style.width = Math.max(100, (el?.parentElement?.clientWidth ?? 240) - 16) + 'px'
      const text = doc.createElement(tag)
      text.className = 'sample'
      text.textContent = name.trim() || 'Text preview'
      doc.head.replaceChildren(sheet)
      doc.body.replaceChildren(text)
    }} />
  return <form className={styles.form} onSubmit={e => {
    e.preventDefault()
    if (!name.trim() || duplicate) return
    save({ ...preset, label: name.trim(), tag }, patch)
    onSave()
  }}>
    <label>Name<Input value={name} maxLength={100} onChange={e => setName(e.target.value)} required /></label>
    {duplicate && <span role="alert">This name is already in use.</span>}
    {creating && <label>Based on<Select value={tag} options={bases.map(t => ({ value: t, label: t === 'p' ? 'Paragraph' : 'Heading ' + t.slice(1) }))}
      onChange={e => setTag(bases.find(t => t === e.target.value) ?? 'p')} /></label>}
    <FontFamilyControl propKey="fontFamily" label="Font family" value={value('fontFamily')} onChange={change} />
    {steps.length > 0 && <label>Type scale<Select value={value('fontSize')} options={[
      { value: '', label: 'Choose a scale step' },
      ...steps.map(s => ({ value: 'var(' + s.name + ')', label: s.groupName + ' · ' + s.step })),
    ]} onChange={e => change('fontSize', e.target.value)} /></label>}
    <div className={styles.fields}>{properties.map(([key, label]) =>
      <label key={key}>{label}<Input value={value(key)} onChange={e => change(key, e.target.value)} /></label>)}</div>
    <div className={styles.actions}>
      <Button type="button" size="xs" variant="ghost" pressed={!mobile} onClick={() => setMobile(false)}>Desktop</Button>
      <Button type="button" size="xs" variant="ghost" pressed={mobile} onClick={() => setMobile(true)}>Mobile</Button>
    </div>
    <div className={styles.preview}>{frame}</div>
    <Button type="submit" size="sm" variant="primary" disabled={!name.trim() || duplicate}>Apply preset</Button>
  </form>
}
