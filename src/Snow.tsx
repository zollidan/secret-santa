import { useEffect, useRef } from 'react'

export default function Snow({ active, still }: { active: boolean; still: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const surface = canvas.current
    const host = surface?.parentElement
    const ctx = surface?.getContext('2d')
    if (!surface || !host || !ctx || !active) return

    let width = 0
    let height = 0
    let frame = 0
    let previous = 0
    const pointer = { x: 0, y: 0, until: 0 }
    const flakes = Array.from({ length: 68 }, (_, index) => ({
      x: (index * 0.61803398875) % 1,
      y: ((index + 9) * 0.41421356237) % 1,
      dx: 0,
      dy: 0,
      vx: 0,
      vy: 0,
      size: index % 11 === 0 ? 2.4 : 0.9 + (index % 5) * 0.23,
      speed: 9 + (index % 7) * 2.9,
    }))

    function draw(time: number) {
      if (!ctx) return
      const dt = previous ? Math.min((time - previous) / 1000, 0.035) : 0
      previous = time
      ctx.clearRect(0, 0, width, height)
      const count = width < 600 ? 38 : flakes.length
      const radius = width < 600 ? 80 : 115

      for (let i = 0; i < count; i++) {
        const flake = flakes[i]
        if (!still) {
          flake.y = (flake.y + flake.speed * dt / height) % 1
          const x = flake.x * width + flake.dx - pointer.x
          const y = flake.y * height + flake.dy - pointer.y
          const distance = Math.hypot(x, y)

          if (pointer.until > time && distance < radius && distance > 0) {
            const force = (1 - distance / radius) * 800 * dt
            flake.vx += x / distance * force
            flake.vy += y / distance * force
          }

          flake.vx += (-flake.dx * 4 - flake.vx * 4) * dt
          flake.vy += (-flake.dy * 4 - flake.vy * 4) * dt
          flake.dx += flake.vx * dt
          flake.dy += flake.vy * dt
        }

        const x = flake.x * width + flake.dx
        const y = flake.y * height + flake.dy
        ctx.fillStyle = i % 11 === 0 ? '#ecf7b5a8' : '#f7ffe974'
        if (i % 11 === 0) {
          ctx.fillRect(x - flake.size, y, flake.size * 2 + 1, 1)
          ctx.fillRect(x, y - flake.size, 1, flake.size * 2 + 1)
        } else {
          ctx.fillRect(x, y, flake.size, flake.size)
        }
      }

      if (!still && !document.hidden) frame = requestAnimationFrame(draw)
    }

    function resize() {
      if (!ctx || !surface || !host) return
      const rect = host.getBoundingClientRect()
      width = rect.width
      height = rect.height
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      surface.width = Math.round(width * dpr)
      surface.height = Math.round(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      cancelAnimationFrame(frame)
      previous = 0
      if (width && height && (still || !document.hidden)) draw(performance.now())
    }

    function repulse(event: PointerEvent) {
      if (!surface) return
      const { left, top } = surface.getBoundingClientRect()
      pointer.x = event.clientX - left
      pointer.y = event.clientY - top
      pointer.until = performance.now() + (event.pointerType === 'touch' ? 360 : 220)
    }

    function onVisibilityChange() {
      cancelAnimationFrame(frame)
      previous = 0
      if (!document.hidden && width && height) frame = requestAnimationFrame(draw)
    }

    const observer = new ResizeObserver(resize)
    observer.observe(host)
    if (!still) {
      host.addEventListener('pointermove', repulse, { passive: true })
      host.addEventListener('pointerdown', repulse, { passive: true })
      document.addEventListener('visibilitychange', onVisibilityChange)
    }

    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      host.removeEventListener('pointermove', repulse)
      host.removeEventListener('pointerdown', repulse)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [active, still])

  return <canvas className="snow" ref={canvas} aria-hidden="true" />
}
