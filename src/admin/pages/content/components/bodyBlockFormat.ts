import type { ChainedCommands } from '@tiptap/core'
import type { ResolvedPos } from '@tiptap/pm/model'
import type { Selection } from '@tiptap/pm/state'
import type { TextPreset } from '@core/framework-schema'
import { nativePresetId } from '@core/framework/textPresets'

export type BodyFormatOption = Pick<TextPreset, 'id' | 'label'> & { tag: TextPreset['tag'] | 'bulletList' | 'orderedList' | 'codeBlock' }
export function bodyFormatOptions(presets: TextPreset[]): BodyFormatOption[] {
  return [...presets, { id: 'bullet-list', label: 'Bullet list', tag: 'bulletList' },
    { id: 'ordered-list', label: 'Numbered list', tag: 'orderedList' },
    { id: 'code-block', label: 'Code block', tag: 'codeBlock' }]
}

export function canCaption(selection: Selection): boolean {
  const pos = selection.$from
  if (!pos.sameParent(selection.$to) || pos.depth !== 1) return false
  const previous = pos.doc.resolve(pos.before()).nodeBefore
  return previous?.type.name === 'media' && previous.attrs.mediaType === 'image'
}

export function applyBodyFormat(chain: ChainedCommands, format: BodyFormatOption): boolean {
  switch (format.tag) {
    case 'bulletList': return chain.toggleBulletList().run()
    case 'orderedList': return chain.toggleOrderedList().run()
    case 'codeBlock': return chain.toggleCodeBlock().run()
    case 'blockquote': return chain.toggleBlockquote().run()
  }
  const attrs = { textPreset: nativePresetId(format.tag) === format.id ? null : format.id }
  if (format.tag === 'p' || format.tag === 'figcaption') return chain.setNode('paragraph', attrs).run()
  return chain.setNode('heading', { ...attrs, level: Number(format.tag.slice(1)) }).run()
}

function formatAt(pos: ResolvedPos): string | null {
  for (let depth = pos.depth; depth > 0; depth--) {
    const node = pos.node(depth)
    switch (node.type.name) {
      case 'heading': return node.attrs.textPreset ?? 'heading-' + node.attrs.level
      case 'bulletList': return 'bullet-list'
      case 'orderedList': return 'ordered-list'
      case 'blockquote': return 'quote'
      case 'codeBlock': return 'code-block'
    }
  }
  return pos.parent.type.name === 'paragraph' ? pos.parent.attrs.textPreset ?? 'paragraph' : null
}

export function selectedBodyFormat(selection: Selection): string | null {
  const { $from, $to } = selection
  if ($from.sameParent($to)) return formatAt($from)
  const formats = new Set<string | null>()
  $from.doc.nodesBetween(selection.from, selection.to, (node, pos) => {
    if (formats.size > 1) return false
    if (!node.isTextblock) return
    if (pos + 1 === selection.to || pos + node.nodeSize - 1 === selection.from) return false
    formats.add(formatAt($from.doc.resolve(pos + 1)))
    return false
  })
  return formats.size === 1 ? formats.values().next().value ?? null : null
}
