const RECENT_POINTS = 50

// Cache the exact polyline in canvas pixels relative to its first sample. Panning
// only translates it, so the stroke and dash widths stay in screen pixels.
export function createMinimapTrailCache(createPath = () => new Path2D()) {
  let cached = null
  return (points, expanded, zoom) => {
    if (!points.length) {
      cached = null
      return null
    }
    const start = expanded ? 0 : Math.max(0, points.length - RECENT_POINTS)
    const count = points.length - start
    const first = points[start], last = points[points.length - 1]
    // The recorder appends immutable samples and evicts from the front at capacity.
    if (cached && cached.points === points && cached.first === first && cached.last === last &&
        cached.count === count && cached.zoom === zoom) return cached

    const path = createPath()
    path.moveTo(0, 0)
    for (let i = start + 1; i < points.length; i++) {
      const p = points[i]
      path.lineTo((p.x - first.x) * zoom, (p.z - first.z) * zoom)
    }
    cached = { points, first, last, count, zoom, path }
    return cached
  }
}

export function strokeMinimapTrail(ctx, trail, centerX, centerY, worldX, worldZ) {
  if (!trail) return
  ctx.save()
  ctx.translate(centerX + (trail.first.x - worldX) * trail.zoom,
                centerY + (trail.first.z - worldZ) * trail.zoom)
  ctx.strokeStyle = 'rgba(255, 200, 0, 0.6)'
  ctx.lineWidth = 2
  ctx.setLineDash([5, 5])
  ctx.stroke(trail.path)
  ctx.restore()
}
