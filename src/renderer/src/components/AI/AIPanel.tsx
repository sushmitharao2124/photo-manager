import React, { useState, useEffect } from 'react'
import { useLibraryStore } from '../../store/useLibraryStore'

interface Trip {
  id: string
  title: string
  start_date: number
  end_date: number
  photo_count: number
  cover_photo_id: string | null
}

interface DuplicateGroup {
  groupId: string
  photoIds: string[]
  similarity: number
  kind: 'exact' | 'near'
}

interface QualityIssue {
  id: string
  quality_score: number
  quality_issues: string[]
}

export function AIPanel(): React.ReactElement {
  const [activeTab, setActiveTab] = useState<'trips' | 'duplicates' | 'quality'>('trips')
  const [trips, setTrips] = useState<Trip[]>([])
  const [dups, setDups] = useState<DuplicateGroup[]>([])
  const [qualityIssues, setQualityIssues] = useState<QualityIssue[]>([])
  const [loading, setLoading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [total, setTotal] = useState(0)
  const { setPhotoIds } = useLibraryStore()

  useEffect(() => {
    const unsubTrip = window.photoAPI.onTripProgress(({ done, total }) => {
      setProgress(done)
      setTotal(total)
    })
    const unsubDup = window.photoAPI.onDupProgress(({ done, total }) => {
      setProgress(done)
      setTotal(total)
    })
    const unsubQuality = window.photoAPI.onQualityProgress(({ done, total }) => {
      setProgress(done)
      setTotal(total)
    })

    return () => {
      unsubTrip()
      unsubDup()
      unsubQuality()
    }
  }, [])

  const runTripDetection = async () => {
    setLoading(true)
    setProgress(0)
    try {
      const result = await window.photoAPI.detectTrips()
      setTrips(result)
    } catch (err) {
      console.error('Trip detection failed:', err)
    }
    setLoading(false)
  }

  const runDuplicateDetection = async () => {
    setLoading(true)
    setProgress(0)
    try {
      const result = await window.photoAPI.detectDuplicates()
      setDups(result)
    } catch (err) {
      console.error('Duplicate detection failed:', err)
    }
    setLoading(false)
  }

  const runQualityAnalysis = async () => {
    setLoading(true)
    setProgress(0)
    try {
      await window.photoAPI.analyzeQuality()
      const photos = await window.photoAPI.queryPhotos({
        limit: 1000,
        offset: 0,
        sortBy: 'quality'
      })
      const issues = photos.photos.filter((p: any) => p.quality_score && p.quality_score < 0.6)
      setQualityIssues(issues)
    } catch (err) {
      console.error('Quality analysis failed:', err)
    }
    setLoading(false)
  }

  const filterByTrip = (tripId: string) => {
    setPhotoIds(null)
  }

  const deleteRejectedDuplicates = (groupId: string) => {
    const group = dups.find((d) => d.groupId === groupId)
    if (!group) return
    if (group.photoIds.length < 2) return
    const toDelete = group.photoIds.slice(1)
    console.log('Would delete:', toDelete)
  }

  const rejectLowQuality = (photoIds: string[]) => {
    photoIds.forEach((id) => {
      window.photoAPI.updateFlag(id, 'reject')
    })
  }

  return (
    <div className="flex flex-col h-full bg-surface-800 border-l border-surface-600">
      <div className="flex gap-2 p-4 border-b border-surface-600">
        <button
          onClick={() => setActiveTab('trips')}
          className={`px-4 py-2 rounded ${activeTab === 'trips' ? 'bg-blue-600 text-white' : 'bg-surface-700 text-gray-300 hover:bg-surface-600'}`}
        >
          Trips
        </button>
        <button
          onClick={() => setActiveTab('duplicates')}
          className={`px-4 py-2 rounded ${activeTab === 'duplicates' ? 'bg-blue-600 text-white' : 'bg-surface-700 text-gray-300 hover:bg-surface-600'}`}
        >
          Duplicates
        </button>
        <button
          onClick={() => setActiveTab('quality')}
          className={`px-4 py-2 rounded ${activeTab === 'quality' ? 'bg-blue-600 text-white' : 'bg-surface-700 text-gray-300 hover:bg-surface-600'}`}
        >
          Quality
        </button>
      </div>

      <div className="flex-1 overflow-auto p-4">
        {activeTab === 'trips' && (
          <div className="space-y-4">
            <button
              onClick={runTripDetection}
              disabled={loading}
              className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded disabled:opacity-50"
            >
              {loading ? 'Detecting Trips...' : 'Detect Trips'}
            </button>
            {loading && (
              <div className="w-full bg-surface-600 rounded h-2">
                <div className="bg-green-500 h-2 rounded" style={{ width: `${(progress / total) * 100}%` }} />
              </div>
            )}
            <div className="space-y-2">
              {trips.map((trip) => (
                <div key={trip.id} className="p-3 bg-surface-700 rounded hover:bg-surface-600 cursor-pointer" onClick={() => filterByTrip(trip.id)}>
                  <div className="font-semibold text-blue-300">{trip.title}</div>
                  <div className="text-sm text-gray-400">{trip.photo_count} photos</div>
                  <div className="text-xs text-gray-500">{new Date(trip.start_date).toLocaleDateString()}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'duplicates' && (
          <div className="space-y-4">
            <button
              onClick={runDuplicateDetection}
              disabled={loading}
              className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded disabled:opacity-50"
            >
              {loading ? 'Detecting Duplicates...' : 'Detect Duplicates'}
            </button>
            {loading && (
              <div className="w-full bg-surface-600 rounded h-2">
                <div className="bg-green-500 h-2 rounded" style={{ width: `${(progress / total) * 100}%` }} />
              </div>
            )}
            <div className="space-y-3">
              {dups.map((group) => (
                <div key={group.groupId} className="p-3 bg-surface-700 rounded">
                  <div className="flex justify-between items-center mb-2">
                    <div className="font-semibold">
                      {group.photoIds.length} photos ({group.kind === 'exact' ? 'Exact' : 'Near'})
                    </div>
                    <button
                      onClick={() => deleteRejectedDuplicates(group.groupId)}
                      className="px-2 py-1 bg-red-600 hover:bg-red-700 text-white text-sm rounded"
                    >
                      Keep Best
                    </button>
                  </div>
                  <div className="text-sm text-gray-400">Similarity: {(group.similarity * 100).toFixed(1)}%</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'quality' && (
          <div className="space-y-4">
            <button
              onClick={runQualityAnalysis}
              disabled={loading}
              className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded disabled:opacity-50"
            >
              {loading ? 'Analyzing Quality...' : 'Analyze Quality'}
            </button>
            {loading && (
              <div className="w-full bg-surface-600 rounded h-2">
                <div className="bg-green-500 h-2 rounded" style={{ width: `${(progress / total) * 100}%` }} />
              </div>
            )}
            {qualityIssues.length > 0 && (
              <>
                <button
                  onClick={() => rejectLowQuality(qualityIssues.map((q) => q.id))}
                  className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded text-sm"
                >
                  Reject All Low Quality
                </button>
                <div className="space-y-2">
                  {qualityIssues.map((issue) => (
                    <div key={issue.id} className="p-2 bg-surface-700 rounded text-sm">
                      <div className="text-yellow-400">Score: {(issue.quality_score * 100).toFixed(0)}%</div>
                      <div className="text-gray-400">{issue.quality_issues.join(', ')}</div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
