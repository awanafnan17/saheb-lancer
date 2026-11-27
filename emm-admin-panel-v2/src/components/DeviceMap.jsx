import { useEffect, useRef, useState } from 'react'
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { ZoomIn, ZoomOut, Locate } from 'lucide-react'

// Fix Leaflet default marker icon issue with bundlers
delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl:
    'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl:
    'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl:
    'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
})

// Custom colored marker
function createDeviceIcon(color = '#6366f1') {
  return L.divIcon({
    className: '',
    html: `<div style="
      width: 24px; height: 24px;
      background: ${color};
      border: 3px solid white;
      border-radius: 50%;
      box-shadow: 0 2px 6px rgba(0,0,0,0.3);
    "></div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    popupAnchor: [0, -14],
  })
}

const onlineIcon = createDeviceIcon('#10b981')
const offlineIcon = createDeviceIcon('#94a3b8')

// Zoom control component
function ZoomControls() {
  const map = useMap()

  return (
    <div className="absolute right-3 top-3 z-[1000] flex flex-col gap-1.5">
      <button
        onClick={() => map.zoomIn()}
        className="flex h-9 w-9 items-center justify-center rounded-lg bg-white shadow-md border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-indigo-600 transition-all active:scale-95"
        title="Zoom in"
        aria-label="Zoom in"
      >
        <ZoomIn size={18} />
      </button>
      <button
        onClick={() => map.zoomOut()}
        className="flex h-9 w-9 items-center justify-center rounded-lg bg-white shadow-md border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-indigo-600 transition-all active:scale-95"
        title="Zoom out"
        aria-label="Zoom out"
      >
        <ZoomOut size={18} />
      </button>
      <button
        onClick={() => map.setView([30, 70], 4)}
        className="flex h-9 w-9 items-center justify-center rounded-lg bg-white shadow-md border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-indigo-600 transition-all active:scale-95 mt-1"
        title="Reset view"
        aria-label="Reset view"
      >
        <Locate size={18} />
      </button>
    </div>
  )
}

// Auto-fit bounds when markers change
function FitBounds({ positions }) {
  const map = useMap()
  const hasInitialized = useRef(false)

  useEffect(() => {
    if (positions.length > 0 && !hasInitialized.current) {
      const bounds = L.latLngBounds(positions)
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 12 })
      hasInitialized.current = true
    }
  }, [positions, map])

  return null
}

export default function DeviceMap({ devices = [] }) {
  const [mapReady, setMapReady] = useState(false)

  // Filter devices that have coordinates
  const devicesWithLocation = devices.filter((d) => {
    const lat = d.latitude ?? d.lat ?? d.location?.lat ?? d.location?.latitude
    const lng = d.longitude ?? d.lng ?? d.lon ?? d.location?.lng ?? d.location?.longitude
    return lat != null && lng != null && !isNaN(lat) && !isNaN(lng)
  })

  const markers = devicesWithLocation.map((d) => {
    const lat = d.latitude ?? d.lat ?? d.location?.lat ?? d.location?.latitude
    const lng = d.longitude ?? d.lng ?? d.lon ?? d.location?.lng ?? d.location?.longitude
    const online =
      d.isOnline || d.status === 'online'
    const name =
      d.deviceName || d.deviceModel || d.model || d.name || d._id || d.id || '-'
    return { lat: Number(lat), lng: Number(lng), online, name, id: d._id || d.id }
  })

  const positions = markers.map((m) => [m.lat, m.lng])

  // Default center (world view if no devices)
  const defaultCenter = [30, 70]
  const defaultZoom = 4

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
        <div className="flex items-center gap-2">
          <div className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
          <h2 className="text-sm font-semibold text-slate-800">Device Locations</h2>
        </div>
        <span className="text-xs text-slate-500">
          {devicesWithLocation.length} device{devicesWithLocation.length !== 1 ? 's' : ''} on map
        </span>
      </div>
      <div className="relative" style={{ height: '380px' }}>
        <MapContainer
          center={defaultCenter}
          zoom={defaultZoom}
          zoomControl={false}
          className="h-full w-full"
          whenReady={() => setMapReady(true)}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <ZoomControls />
          {mapReady && <FitBounds positions={positions} />}
          {markers.map((m) => (
            <Marker
              key={m.id}
              position={[m.lat, m.lng]}
              icon={m.online ? onlineIcon : offlineIcon}
            >
              <Popup>
                <div className="text-sm">
                  <p className="font-semibold">{m.name}</p>
                  <p className={m.online ? 'text-emerald-600' : 'text-slate-500'}>
                    {m.online ? '● Online' : '○ Offline'}
                  </p>
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
        {devicesWithLocation.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/80 backdrop-blur-[2px] z-[500]">
            <div className="text-center">
              <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100">
                <Locate size={20} className="text-slate-400" />
              </div>
              <p className="text-sm font-medium text-slate-600">No device locations available</p>
              <p className="text-xs text-slate-400 mt-1">Devices with GPS data will appear here</p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
