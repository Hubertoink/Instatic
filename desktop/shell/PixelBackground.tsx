// Adapted from the Toolcraft Pixel Field component. See desktop/licenses/Toolcraft.md.

import { useEffect, useRef } from 'react'

/** CSS pixels for sizes, 0–1 for intensities. Speeds are time multipliers. */
const pixelDefaults = {
  pixelSize: 5,
  gap: 5,
  density: 0.72,
  pixelColor: '#a7b3b0',
  accentColor: '#c5f5da',
  animationSpeed: 0.8,
  twinkleIntensity: 0.65,
  waveStrength: 0.84,
  waveSpeed: 0.55,
  mouseReaction: true,
  rippleRadius: 145,
  rippleStrength: 0.55,
  maxParticles: 8500,
  mobileDensityMultiplier: 0.48,
  fadeEdges: true,
  randomClusters: true,
  noiseAmount: 0.32,
}

type PixelSettings = typeof pixelDefaults

const tau = Math.PI * 2
const unit = (value: number) => Math.min(1, Math.max(0, value))

function hash(index: number, salt: number) {
  let n = Math.imul(index ^ salt, 0x45d9f3b)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

type Dot = { x: number; y: number; ridge: number; phase: number; rate: number; ink: number; weight: number }
type Pointer = {
  x: number
  y: number
  active: boolean
  glow: number
  ripples: { x: number; y: number; age: number }[]
}

/** Sample disjoint grid intervals. Setup and drawing both stay bounded by maxParticles,
 * even when a very fine grid covers an ultrawide display. Nothing is re-randomized per frame. */
function makeGrid(w: number, h: number, mobile: boolean, p: PixelSettings, scale = 1) {
  const size = Math.max(0.5, p.pixelSize)
  const pitch = size + Math.max(0, p.gap)
  const cols = Math.max(1, Math.floor((w + p.gap) / pitch))
  const rows = Math.max(1, Math.floor((h + p.gap) / pitch))
  const cells = cols * rows
  const density = unit(p.density) * (mobile ? unit(p.mobileDensityMultiplier) : 1)
  const count = Math.max(0, Math.min(50000, Math.floor(p.maxParticles), Math.round(cells * density)))
  const dots: Dot[] = []
  for (let i = 0; i < count; i++) {
    const start = Math.floor((i * cells) / count)
    const end = Math.floor(((i + 1) * cells) / count)
    const cell = start + Math.floor(hash(i, 41) * (end - start))
    const col = cell % cols
    const row = Math.floor(cell / cols)
    const u = (col + 0.5) / cols
    const v = (row + 0.5) / rows
    const edge = p.fadeEdges ? unit(Math.min(u, 1 - u, v, 1 - v) * 9 + 0.08) : 1
    const patch = p.randomClusters
      ? 0.65 + 0.35 * Math.sin(u * 19 + Math.cos(v * 9)) * Math.cos(v * 15 - u * 7)
      : 1
    const grain = 1 - unit(p.noiseAmount) * hash(cell, 79)
    // Curved contour bands sit on a stationary square lattice.
    const ridge = (v - 0.52 + 0.29 * Math.sin(5.4 * u - 0.6) + 0.14 * Math.sin(8 * u + v * 3)) * 8.6
    const x = (w - cols * pitch + p.gap) / 2 + col * pitch
    const y = (h - rows * pitch + p.gap) / 2 + row * pitch
    dots.push({
      x: Math.round(x * scale) / scale,
      y: Math.round(y * scale) / scale,
      ridge,
      ink: hash(cell, 213),
      phase: tau * hash(cell, 71),
      rate: 0.48 + hash(cell, 13),
      weight: edge * patch * grain,
    })
  }
  return dots
}

function paint(ctx: CanvasRenderingContext2D, dots: Dot[], p: PixelSettings, time: number, pointer: Pointer) {
  ctx.globalAlpha = 1
  const speed = time * Math.max(0, p.waveSpeed) * 0.55
  const radius = Math.max(1, p.rippleRadius)
  const size = Math.max(0.5, p.pixelSize)
  for (const dot of dots) {
    const crest = (1 + Math.cos(dot.ridge - speed)) * 0.5
    const wave = crest * crest * crest * crest
    const pulse = (1 + Math.sin(dot.phase + time * dot.rate)) * 0.5
    const twinkle = 1 - unit(p.twinkleIntensity) * (1 - pulse * pulse)
    let alpha = dot.weight * (0.32 + unit(p.waveStrength) * (wave * 0.88 - 0.26)) * twinkle
    let light = 0
    let offsetX = 0
    let offsetY = 0
    if (p.mouseReaction && pointer.glow > 0.001) {
      const dx = (dot.x - pointer.x) / radius,
        dy = (dot.y - pointer.y) / radius
      light = unit(1 - dx * dx - dy * dy) ** 2 * pointer.glow * 0.75
    }
    for (const ripple of pointer.ripples) {
      const dx = dot.x + size / 2 - ripple.x
      const dy = dot.y + size / 2 - ripple.y
      if (Math.abs(dx) > radius + 30 || Math.abs(dy) > radius + 30) continue
      const distance = Math.hypot(dx, dy)
      const progress = ripple.age / 1.1
      const phase = (distance - progress * radius) / 30
      if (distance < 1 || Math.abs(phase) >= 1) continue
      const envelope = (1 - phase * phase) ** 2 * (1 - progress) * Math.min(1, ripple.age * 14)
      const shift = Math.sin(phase * Math.PI) * envelope * p.rippleStrength * 34
      offsetX += (dx / distance) * shift
      offsetY += (dy / distance) * shift
      light += envelope * p.rippleStrength * 0.6
    }
    alpha = unit(alpha + light)
    if (alpha < 0.004) continue
    ctx.fillStyle = dot.ink < 0.23 ? p.accentColor : p.pixelColor
    ctx.globalAlpha = alpha
    ctx.fillRect(dot.x + Math.round(offsetX), dot.y + Math.round(offsetY), size, size)
  }
  ctx.globalAlpha = 1
}

export function PixelBackground({ className }: { className: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const p = pixelDefaults
    let elapsed = 0
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const narrow = window.matchMedia('(max-width: 640px)')
    const pointer: Pointer = { x: 0, y: 0, active: false, glow: 0, ripples: [] }
    let width = 0,
      height = 0,
      pending = 0,
      last = 0
    let visible = true
    let dots: Dot[] = []

    function schedule() {
      if (!pending && visible && !document.hidden && width && height) pending = requestAnimationFrame(frame)
    }
    function frame(now: number) {
      pending = 0
      const dt = last ? Math.min((now - last) / 1000, 0.064) : 0
      last = now
      if (!reduced.matches) elapsed += dt * Math.max(0, p.animationSpeed)
      pointer.glow +=
        ((pointer.active ? 1 : 0) - pointer.glow) * (reduced.matches ? 1 : 1 - Math.exp(-dt * 15))
      for (const ripple of pointer.ripples) ripple.age += dt
      while (pointer.ripples.length && pointer.ripples[0].age >= 1.1) pointer.ripples.shift()
      ctx!.clearRect(0, 0, width, height)
      paint(ctx!, dots, p, elapsed, pointer)
      if (
        !reduced.matches &&
        (p.animationSpeed > 0 || pointer.ripples.length || Math.abs(pointer.glow - Number(pointer.active)) > 0.001)
      )
        schedule()
    }
    function resize() {
      width = canvas!.clientWidth
      height = canvas!.clientHeight
      if (!width || !height) return
      // Cap the backing store on high-DPI and very large displays.
      const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(8388608 / (width * height)))
      canvas!.width = Math.max(1, Math.round(width * dpr))
      canvas!.height = Math.max(1, Math.round(height * dpr))
      ctx!.setTransform(canvas!.width / width, 0, 0, canvas!.height / height, 0, 0)
      dots = makeGrid(width, height, narrow.matches || width <= 640, p, dpr)
      schedule()
    }
    function visibility() {
      if (pending) cancelAnimationFrame(pending)
      pending = 0
      last = 0
      if (reduced.matches || document.hidden || !visible) {
        pointer.ripples.length = 0
        pointer.active = false
        pointer.glow = 0
      }
      schedule()
    }
    function leave() {
      pointer.active = false
      schedule()
    }
    function move(event: PointerEvent) {
      if (reduced.matches || event.pointerType === 'touch' || !visible) return
      const rect = canvas!.getBoundingClientRect()
      const x = ((event.clientX - rect.left) * width) / rect.width
      const y = ((event.clientY - rect.top) * height) / rect.height
      if (!(x >= 0 && x < width && y >= 0 && y < height)) {
        if (pointer.active) leave()
        return
      }
      // A new ring begins on entry or after a deliberate move, never on every pointer event.
      const recent = pointer.ripples.at(-1)
      if (!recent || (recent.age > 0.20 && (!pointer.active || Math.hypot(x - recent.x, y - recent.y) > 24))) {
        pointer.ripples.push({ x, y, age: 0 })
      }
      pointer.active = true
      pointer.x = x
      pointer.y = y
      schedule()
    }
    function out(event: PointerEvent) {
      if (!event.relatedTarget) leave()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      visibility()
    })
    intersection.observe(canvas)
    reduced.addEventListener('change', visibility)
    narrow.addEventListener('change', resize)
    document.addEventListener('visibilitychange', visibility)
    if (p.mouseReaction) {
      window.addEventListener('pointermove', move, { passive: true })
      window.addEventListener('pointerout', out)
      window.addEventListener('blur', leave)
    }
    resize()
    return () => {
      cancelAnimationFrame(pending)
      observer.disconnect()
      intersection.disconnect()
      narrow.removeEventListener('change', resize)
      reduced.removeEventListener('change', visibility)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerout', out)
      window.removeEventListener('blur', leave)
    }
  }, [])

  return <canvas aria-hidden="true" ref={canvasRef} className={className} />
}
