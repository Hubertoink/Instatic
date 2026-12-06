import type { TokenizerExtension } from 'marked'

export function serializeAlignedBlock(tag: 'p' | 'h2' | 'h3' | 'h4', alignment: unknown, content: string, preset?: unknown): string | null {
  const align = typeof alignment === 'string' && ['left', 'center', 'right', 'justify'].includes(alignment) ? ` align="${alignment}"` : ''
  const style = typeof preset === 'string' && /^[a-z][a-z0-9-]{0,79}$/.test(preset) ? ` data-text-preset="${preset}"` : ''
  return align || style ? `<${tag}${align}${style}>${content}</${tag}>` : null
}

/** Restricted HTML wrapper; its contents remain editable Markdown. */
export const alignedBlock: TokenizerExtension = {
  name: 'instaticAlignedBlock',
  level: 'block',
  start: (src) => src.search(/<(?:p|h[2-4]) (?:align|data-text-preset)="/),
  tokenizer(src) {
    const match = src.match(/^<(p|h[2-4])(?: align="(left|center|right|justify)")?(?: data-text-preset="([a-z][a-z0-9-]{0,79})")?>([\s\S]*?)<\/\1>(?:\n|$)/)
    if (!match || (!match[2] && !match[3])) return undefined
    return {
      type: 'instaticAlignedBlock', raw: match[0],
      tag: match[1], alignment: match[2], preset: match[3], tokens: this.lexer.inlineTokens(match[4]),
    }
  },
}
