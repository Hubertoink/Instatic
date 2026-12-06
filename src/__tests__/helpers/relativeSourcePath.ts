import { relative, sep } from 'node:path'

/** Source rules use repository paths with forward slashes on every host. */
export function relativeSourcePath(root: string, file: string): string {
  return relative(root, file).split(sep).join('/')
}
