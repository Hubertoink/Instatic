import { markdownToProseMirrorDoc, proseMirrorDocToMarkdown } from '@core/markdown/markdownDocument'
import { renderMarkdownToHtml } from '@core/markdown/renderMarkdown'
import { afterEach, describe, expect, it } from 'bun:test'
import { act, cleanup, render, waitFor } from '@testing-library/react'
import { Editor } from '@tiptap/core'
import { bodyDocumentExtensions } from '@content/bodyDocumentExtensions'
import { BodyBubbleMenu } from '@content/components/BodyBubbleMenu/BodyBubbleMenu'

let editor: Editor | null = null

function mountEditor(): Editor {
  const element = document.createElement('div')
  document.body.appendChild(element)
  editor = new Editor({
    element,
    extensions: bodyDocumentExtensions(),
    content: {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Title' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Some body text' }] },
      ],
    },
  })
  return editor
}

afterEach(() => {
  cleanup()
  editor?.destroy()
  editor = null
  document.body.innerHTML = ''
})

describe('body editor text alignment', () => {
  it('persists heading and paragraph alignment through the shared editor and publisher', () => {
    const ed = mountEditor()
    ed.chain().setTextSelection(1).setTextAlign('center').run()
    ed.chain().setTextSelection(9).setTextAlign('right').run()
    const markdown = proseMirrorDocToMarkdown(ed.getJSON())
    ed.commands.setContent(markdownToProseMirrorDoc(markdown))
    expect(ed.state.doc.child(0).attrs.textAlign).toBe('center')
    expect(ed.state.doc.child(1).attrs.textAlign).toBe('right')
    const html = renderMarkdownToHtml(markdown)
    expect(html).toContain('instatic-content-align--center')
    expect(html).toContain('instatic-content-align--right')
  })

  it('offers the persisted alignments in the bubble menu', async () => {
    const ed = mountEditor()
    render(<BodyBubbleMenu editor={ed} />)

    act(() => {
      ed.chain().focus().setTextSelection({ from: 9, to: 13 }).run()
    })

    // The mark buttons prove the toolbar itself rendered.
    const bar = await waitFor(() => {
      const found = document.querySelector('[data-testid="content-bubble-menu"]')
      if (!found) throw new Error('bubble menu not rendered')
      return found
    })
    const labels = Array.from(bar.querySelectorAll('button')).map(
      (button) => button.getAttribute('aria-label') ?? button.textContent ?? '',
    )
    expect(labels).toContain('Bold (Cmd-B)')
    expect(labels.filter((label) => /align|justify/i.test(label))).toEqual(['Align left', 'Align center', 'Align right', 'Justify'])
  })
})
