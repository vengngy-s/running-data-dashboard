import { useEffect, useRef } from 'react'
import L from 'leaflet'
import type { StreamPoint } from '../lib/types'
import { palette, useTheme } from '../lib/theme'

/** Route on an OpenStreetMap basemap (free, no API key). */
export default function RouteMap({ points }: { points: StreamPoint[] }) {
  const el = useRef<HTMLDivElement>(null)
  const { theme } = useTheme()
  useEffect(() => {
    if (!el.current) return
    const coords = points.filter((p) => p.lat != null && p.lng != null).map((p) => [p.lat!, p.lng!] as [number, number])
    if (coords.length < 2) return
    const map = L.map(el.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: false })
    const c = palette()
    // OpenStreetMap's free tiles (no API key). Dark mode darkens them with a CSS filter (see index.css).
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map)
    const line = L.polyline(coords, { color: c.accent, weight: 4, opacity: 0.95, lineJoin: 'round' }).addTo(map)
    L.circleMarker(coords[0], { radius: 7, color: c.panel, weight: 2, fillColor: c.good, fillOpacity: 1 }).addTo(map).bindTooltip('Start')
    L.circleMarker(coords[coords.length - 1], { radius: 7, color: c.panel, weight: 2, fillColor: c.bad, fillOpacity: 1 }).addTo(map).bindTooltip('Finish')
    map.fitBounds(line.getBounds(), { padding: [24, 24] })
    return () => {
      map.remove()
    }
  }, [points, theme])
  return <div ref={el} className="h-72 w-full sm:h-96" role="img" aria-label="Route map" />
}
