import React, { useEffect, useState, useCallback, useMemo } from 'react'
import Map, { Marker, Popup } from 'react-map-gl/maplibre'
import Supercluster from 'supercluster'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Photo } from '../../../../shared/types'

interface GeoPhoto extends Photo {
  latitude: number
  longitude: number
}

const OSM_STYLE = {
  version: 8 as const,
  sources: {
    osm: {
      type: 'raster' as const,
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors'
    }
  },
  layers: [{ id: 'osm', type: 'raster' as const, source: 'osm' }]
}

export function MapView(): React.ReactElement {
  const [photos, setPhotos] = useState<GeoPhoto[]>([])
  const [viewport, setViewport] = useState({ latitude: 20, longitude: 0, zoom: 2 })
  const [popup, setPopup] = useState<GeoPhoto | null>(null)
  const [bounds, setBounds] = useState<[number, number, number, number]>([-180, -85, 180, 85])

  useEffect(() => {
    window.photoAPI.getPhotosWithGPS().then((ps) => {
      setPhotos(ps.filter((p): p is GeoPhoto => p.latitude != null && p.longitude != null))
    })
  }, [])

  const supercluster = useMemo(() => {
    const sc = new Supercluster({ radius: 60, maxZoom: 16 })
    sc.load(photos.map((p) => ({
      type: 'Feature' as const,
      geometry: { type: 'Point' as const, coordinates: [p.longitude, p.latitude] },
      properties: { id: p.id, photo: p }
    })))
    return sc
  }, [photos])

  const clusters = useMemo(() => {
    return supercluster.getClusters(bounds, Math.floor(viewport.zoom))
  }, [supercluster, bounds, viewport.zoom])

  const handleMapMove = useCallback((evt: { viewState: typeof viewport; target: { getBounds?: () => { toArray: () => [[number, number], [number, number]] } } }) => {
    setViewport(evt.viewState)
    const b = evt.target.getBounds?.().toArray()
    if (b) setBounds([b[0][0], b[0][1], b[1][0], b[1][1]])
  }, [])

  return (
    <Map
      {...viewport}
      mapStyle={OSM_STYLE}
      onMove={handleMapMove}
      style={{ width: '100%', height: '100%' }}
      attributionControl={{ compact: true }}
    >
      {clusters.map((cluster) => {
        const [lng, lat] = cluster.geometry.coordinates
        const isCluster = cluster.properties.cluster

        if (isCluster) {
          const count = cluster.properties.point_count as number
          const size = Math.min(40 + Math.log(count) * 8, 80)
          return (
            <Marker key={cluster.id} longitude={lng} latitude={lat}>
              <div
                className="rounded-full bg-blue-600/80 border-2 border-blue-400 text-white text-xs font-bold flex items-center justify-center cursor-pointer hover:bg-blue-500 transition-colors"
                style={{ width: size, height: size }}
                onClick={() => {
                  const zoom = supercluster.getClusterExpansionZoom(cluster.id as number)
                  setViewport((v) => ({ ...v, latitude: lat, longitude: lng, zoom }))
                }}
              >
                {count}
              </div>
            </Marker>
          )
        }

        const photo = cluster.properties.photo as GeoPhoto
        return (
          <Marker key={photo.id} longitude={lng} latitude={lat}>
            <div
              className="w-8 h-8 rounded-full overflow-hidden border-2 border-white/70 cursor-pointer hover:border-white hover:scale-110 transition-transform shadow-lg"
              onClick={() => setPopup(photo)}
            >
              {photo.thumb_path ? (
                <img
                  src={`http://localhost:9876/api/thumb/${photo.id}`}
                  alt=""
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-blue-700 flex items-center justify-center text-xs">📷</div>
              )}
            </div>
          </Marker>
        )
      })}

      {popup && (
        <Popup
          longitude={popup.longitude}
          latitude={popup.latitude}
          anchor="bottom"
          onClose={() => setPopup(null)}
          closeButton={true}
          className="z-50"
        >
          <div className="p-1 min-w-32">
            {popup.thumb_path && (
              <img
                src={`http://localhost:9876/api/thumb/${popup.id}`}
                alt=""
                className="w-32 h-24 object-cover rounded mb-2"
              />
            )}
            {popup.date_taken && (
              <p className="text-xs text-gray-600">{new Date(popup.date_taken).toLocaleDateString()}</p>
            )}
            {popup.camera_model && (
              <p className="text-xs text-gray-500">{popup.camera_model}</p>
            )}
          </div>
        </Popup>
      )}
    </Map>
  )
}
