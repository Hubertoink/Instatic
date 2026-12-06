import { Extension } from '@tiptap/core'

export const TextPresetAttribute = Extension.create({
  name: 'textPresetAttribute',
  addGlobalAttributes() {
    return [{
      types: ['paragraph', 'heading'],
      attributes: {
        textPreset: {
          default: null,
          keepOnSplit: false,
          parseHTML: el => [...el.classList].find(c => /^instatic-text-[a-z][a-z0-9-]{0,79}$/.test(c))?.slice('instatic-text-'.length) ?? null,
          renderHTML: attrs => attrs.textPreset ? { class: 'instatic-text-' + attrs.textPreset } : {},
        },
      },
    }]
  },
})
