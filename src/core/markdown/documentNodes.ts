import type { MediaImagePresentation } from './mediaImagePresentation'
import type { JSONNode } from './proseMirrorJson'

export function mediaNode(
  mediaType: 'image' | 'video',
  src: string,
  alt: string,
  presentation: Partial<MediaImagePresentation> = {},
): JSONNode {
  return {
    type: 'media',
    attrs: {
      mediaType,
      src,
      alt,
      size: presentation.size ?? 'l',
      lightbox: presentation.lightbox ?? false,
      title: presentation.title ?? '',
    },
  }
}
