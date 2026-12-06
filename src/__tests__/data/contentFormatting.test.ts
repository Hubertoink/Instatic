import { describe, expect, it } from 'bun:test'
import { markdownToProseMirrorDoc, proseMirrorDocToMarkdown } from '@core/markdown/markdownDocument'
import type { JSONNode } from '@core/markdown/proseMirrorJson'
import { renderMarkdownToHtml } from '@core/markdown/renderMarkdown'
import { RICHTEXT_CONTENT_CONFIG, sanitizeRichtext } from '@core/sanitize'

describe('persisted content formatting', () => {
  for (const textAlign of ['left', 'center', 'right', 'justify']) {
    for (const type of ['paragraph', 'heading']) {
      it(`preserves ${textAlign} ${type} alignment and inline formatting`, () => {
        const doc: JSONNode = { type: 'doc', content: [{ type,
          attrs: { ...(type === 'heading' ? { level: 3 } : {}), textAlign },
          content: [{ type: 'text', text: 'Desktop', marks: [{ type: 'bold' }] }],
        }] }
        const markdown = proseMirrorDocToMarkdown(doc)
        expect(markdown).not.toBe('**Desktop**')
        expect(markdownToProseMirrorDoc(markdown)).toEqual(doc)
        expect(renderMarkdownToHtml(markdown)).toContain(`style="text-align:${textAlign}"><strong>Desktop</strong>`)
      })
    }
  }

  it('keeps a styled heading editable with its alignment and inline marks', () => {
    const md = '<h3 align="center" data-text-preset="custom-intro">The **river**</h3>'
    const doc = markdownToProseMirrorDoc(md)
    expect(doc.content[0].attrs).toEqual({ level: 3, textAlign: 'center', textPreset: 'custom-intro' })
    expect(proseMirrorDocToMarkdown(doc)).toBe(md)
    expect(sanitizeRichtext(renderMarkdownToHtml(md))).toContain('instatic-text-custom-intro')
  })

  it('publishes an adjacent caption inside the image figure and preserves its source link', () => {
    const md = '![River](/uploads/river.jpg "lightbox")\n\n<p data-text-preset="caption">[(1)](#note) The river.</p>\n\nNext.'
    const doc = markdownToProseMirrorDoc(md)
    const html = sanitizeRichtext(renderMarkdownToHtml(proseMirrorDocToMarkdown(doc)), RICHTEXT_CONTENT_CONFIG)
    expect(html).toContain('<figure><a')
    expect(html).toContain('<figcaption class="instatic-text-caption"><a href="#note"')
    expect(html).toContain('</figcaption></figure>')
    expect(html).toContain('<p>Next.</p>')
    expect(renderMarkdownToHtml('No image.\n\n<p data-text-preset="caption">Note</p>')).not.toContain('<figure>')
  })

  it('round trips downloads and emits an actual download link', () => {
    const markdown = '[Wallpaper](/uploads/wallpaper.png "instatic:download")'
    expect(proseMirrorDocToMarkdown(markdownToProseMirrorDoc(markdown))).toBe(markdown)
    expect(renderMarkdownToHtml(markdown)).toBe('<p><a href="/uploads/wallpaper.png" download>Wallpaper</a></p>')
    expect(renderMarkdownToHtml('[Wallpaper](/uploads/wallpaper.png)')).not.toContain(' download')
  })

  it('retains URL safety for download links', () => {
    expect(renderMarkdownToHtml('[bad](javascript:alert%281%29 "instatic:download")')).not.toContain('href="javascript:')
  })

  it('retains alignment and downloads through publisher sanitization', () => {
    const html = sanitizeRichtext(renderMarkdownToHtml('<p align="center">[File](/uploads/file.pdf "instatic:download")</p>'), RICHTEXT_CONTENT_CONFIG)
    expect(html).toContain('class="instatic-content-align--center"')
    expect(html).toContain('download=""')
    expect(html).not.toContain('target="_blank"')
    expect(html).not.toContain('style=')
  })

  it('keeps adjacent aligned blocks and surrounding paragraphs separate', () => {
    const markdown = 'Before\n\n<p align="center">One</p>\n\n<h2 align="right">Two</h2>\n\nAfter'
    expect(proseMirrorDocToMarkdown(markdownToProseMirrorDoc(markdown))).toBe(markdown)
  })
})
