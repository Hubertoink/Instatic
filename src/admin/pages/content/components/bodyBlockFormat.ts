import type { ResolvedPos } from '@tiptap/pm/model'
import type { Selection } from '@tiptap/pm/state'

export const BODY_BLOCK_FORMATS = [
  'Paragraph', 'Heading 2', 'Heading 3', 'Heading 4', 'Bullet list', 'Numbered list', 'Quote', 'Code block',
] as const

export type BodyBlockFormat = (typeof BODY_BLOCK_FORMATS)[number]

function formatAt(pos: ResolvedPos): BodyBlockFormat | null {
  for (let depth = pos.depth; depth > 0; depth--) {
    const node = pos.node(depth)
    switch (node.type.name) {
      case 'heading':
        switch (node.attrs.level) {
          case 2: return 'Heading 2'
          case 3: return 'Heading 3'
          case 4: return 'Heading 4'
          default: return null
        }
      case 'bulletList': return 'Bullet list'
      case 'orderedList': return 'Numbered list'
      case 'blockquote': return 'Quote'
      case 'codeBlock': return 'Code block'
    }
  }
  return pos.parent.type.name === 'paragraph' ? 'Paragraph' : null
}

export function selectedBodyFormat(selection: Selection): BodyBlockFormat | null {
  const { $from, $to } = selection
  if ($from.sameParent($to)) return formatAt($from)
  const formats = new Set<BodyBlockFormat | null>()
  $from.doc.nodesBetween(selection.from, selection.to, (node, pos) => {
    if (formats.size > 1) return false
    if (!node.isTextblock) return
    // Dragging up to the start of the next paragraph selects no text in that paragraph.
    if (pos + 1 === selection.to || pos + node.nodeSize - 1 === selection.from) return false
    formats.add(formatAt($from.doc.resolve(pos + 1)))
    return false
  })
  return formats.size === 1 ? formats.values().next().value ?? null : null
}
