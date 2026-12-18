import { useEffect, useRef } from 'react'
import L from 'leaflet'
import type { StreamPoint } from '../lib/types'

/** Route on a dark CARTO basemap (free, OpenStreetMap data). */
export default function RouteMap({ points }: { points: StreamPoint[] }) {
  const el = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!el.current) return
    const coords = points.filter((p) => p.lat != null && p.lng != null).map((p) => [p.lat!, p.lng!] as [number, number])
    if (coords.length < 2) return
    const map = L.map(el.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: false })
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      maxZoom: 19,
      subdomains: 'abcd',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
    }).addTo(map)
    const line = L.polyline(coords, { color: '#f26a1b', weight: 4, opacity: 0.95, lineJoin: 'round' }).addTo(map)
    L.circleMarker(coords[0], { radius: 7, color: '#121a2b', weight: 2, fillColor: '#0aac23', fillOpacity: 1 }).addTo(map).bindTooltip('Start')
    L.circleMarker(coords[coords.length - 1], { radius: 7, color: '#121a2b', weight: 2, fillColor: '#eb6263', fillOpacity: 1 }).addTo(map).bindTooltip('Finish')
    map.fitBounds(line.getBounds(), { padding: [24, 24] })
    return () => {
      map.remove()
    }
  }, [points])
  return <div ref={el} className="h-72 w-full sm:h-96" role="img" aria-label="Route map" />
}
