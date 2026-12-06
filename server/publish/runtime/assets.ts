import { binaryResponse } from '../../binary'
import { getPublishedRuntimeAsset } from '../../repositories/runtimeAsset'
import type { RouteHandler, ServerRuntime } from '../../serverRuntime'
import { readPreviewAsset } from '../branchPreviewAssets'
import { IMAGE_LIGHTBOX_RUNTIME_JS } from '../imageLightboxRuntime'
import { SCROLL_ANIMATION_RUNTIME_JS } from '../scrollAnimationRuntime'
import { readStaticAsset } from '../staticArtefact'

const interactionScripts = new Map([
  ['/_instatic/image-lightbox-runtime.js', IMAGE_LIGHTBOX_RUNTIME_JS],
  ['/_instatic/scroll-animation-runtime.js', SCROLL_ANIMATION_RUNTIME_JS],
])

export const tryServeInteractionRuntime: RouteHandler = (req, _runtime, _url, pathname) => {
  if (req.method !== 'GET') return null
  const script = interactionScripts.get(pathname)
  if (script === undefined) return null
  return new Response(script, { headers: {
    'Content-Type': 'text/javascript; charset=utf-8',
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  } })
}

export async function tryServeRuntimeAsset(req: Request, runtime: ServerRuntime, _url: URL, pathname: string): Promise<Response | null> {
  if (req.method !== 'GET' || !pathname.startsWith('/_instatic/assets/')) return null

  // Allowlist the asset kinds the publisher emits here (JS/CSS/maps/fonts/raster).
  // An unrecognised extension is a hard 404, so a file planted in the published
  // tree (e.g. an SVG) is never served back as active content (GHSA-5h25).
  const contentType = contentTypeForAssetPath(pathname)
  if (!contentType) return new Response('Not found', { status: 404 })

  // No CSP is set for non-admin paths globally, so deny scripting and MIME
  // sniffing on what we do serve here.
  const hardening = {
    'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'",
  }

  // Branch preview bundles live in memory and are never cached by the
  // browser beyond their content-derived build id.
  const previewAsset = readPreviewAsset(pathname)
  if (previewAsset) {
    return binaryResponse(previewAsset.bytes, {
      headers: { 'content-type': previewAsset.contentType, 'cache-control': 'no-store', ...hardening },
    })
  }

  // Disk-first: a full publish bakes the runtime JS into the active slot, so
  // published pages serve their scripts straight off disk (no DB round-trip,
  // no rebuild). Content-hashed filenames keep `immutable` caching correct.
  if (runtime.uploadsDir) {
    const bytes = await readStaticAsset(runtime.uploadsDir, pathname)
    if (bytes) {
      return binaryResponse(bytes, {
        headers: {
          'content-type': contentType,
          'cache-control': 'public, max-age=31536000, immutable',
          ...hardening,
        },
      })
    }
  }

  // Fallback: assets stored in the DB (preview, or a publish whose disk write
  // failed). The live renderer keeps working off these.
  const runtimeAsset = await getPublishedRuntimeAsset(runtime.db, pathname)
  if (!runtimeAsset) return null
  return binaryResponse(runtimeAsset.bytes, {
    headers: {
      'content-type': runtimeAsset.contentType,
      'cache-control': 'public, max-age=31536000, immutable',
      ...hardening,
    },
  })
}

/**
 * Content type for a `/_instatic/assets/*` path, or `null` when the extension
 * is not one the publisher emits here — an allowlist, so `null` means the
 * caller 404s rather than serving active content like SVG/HTML (GHSA-5h25).
 */
function contentTypeForAssetPath(pathname: string): string | null {
  if (pathname.endsWith('.js') || pathname.endsWith('.mjs')) return 'text/javascript; charset=utf-8'
  if (pathname.endsWith('.css')) return 'text/css; charset=utf-8'
  if (pathname.endsWith('.map') || pathname.endsWith('.json')) return 'application/json; charset=utf-8'
  if (pathname.endsWith('.png')) return 'image/png'
  if (pathname.endsWith('.jpg') || pathname.endsWith('.jpeg')) return 'image/jpeg'
  if (pathname.endsWith('.gif')) return 'image/gif'
  if (pathname.endsWith('.webp')) return 'image/webp'
  if (pathname.endsWith('.avif')) return 'image/avif'
  if (pathname.endsWith('.woff2')) return 'font/woff2'
  if (pathname.endsWith('.woff')) return 'font/woff'
  if (pathname.endsWith('.ttf')) return 'font/ttf'
  if (pathname.endsWith('.otf')) return 'font/otf'
  return null
}
