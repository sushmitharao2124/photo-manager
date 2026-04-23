import sharp from 'sharp'
import { getDb } from '../db/queries'

interface QualityAnalysis {
  score: number
  issues: string[]
}

interface ChannelStats {
  mean: number
  std: number
}

export async function analyzeQuality(
  onProgress: (done: number, total: number) => void
): Promise<{ analyzed: number; avgScore: number }> {
  const db = getDb()
  const BATCH = 25

  const photos = db.prepare(
    `SELECT id, file_path FROM photos WHERE quality_score IS NULL LIMIT ?`
  ).all(BATCH) as { id: string; file_path: string }[]

  if (!photos.length) return { analyzed: 0, avgScore: 0 }

  let totalScore = 0
  const updateStmt = db.prepare(
    'UPDATE photos SET quality_score = ?, quality_issues = ? WHERE id = ?'
  )

  for (const photo of photos) {
    try {
      const analysis = await analyzePhotoQuality(photo.file_path)
      totalScore += analysis.score

      const tx = db.transaction(() => {
        updateStmt.run(
          analysis.score,
          JSON.stringify(analysis.issues),
          photo.id
        )
      })
      tx()
    } catch {
      // Skip if file unreadable
    }
    onProgress(photos.indexOf(photo) + 1, photos.length)
  }

  return {
    analyzed: photos.length,
    avgScore: photos.length > 0 ? totalScore / photos.length : 0
  }
}

async function analyzePhotoQuality(filePath: string): Promise<QualityAnalysis> {
  try {
    const stats = await sharp(filePath).stats()
    const issues: string[] = []

    const channels = stats.channels
    const channelStats: ChannelStats[] = channels.map((c) => ({
      mean: c.mean,
      std: c.std
    }))

    // Blur detection: low standard deviation across channels = little variation = blurry
    const avgStd = channelStats.reduce((sum, c) => sum + c.std, 0) / channelStats.length
    const blurScore = Math.min(1, avgStd / 50)  // Normalize: 50+ std = sharp
    if (blurScore < 0.3) issues.push('blurry')

    // Exposure detection
    const avgMean = channelStats.reduce((sum, c) => sum + c.mean, 0) / channelStats.length
    if (avgMean < 40) {
      issues.push('underexposed')
    } else if (avgMean > 220) {
      issues.push('overexposed')
    }

    // Composite score: blur + exposure
    let exposureScore = 1.0
    if (avgMean < 40 || avgMean > 220) exposureScore = 0.5
    else if (avgMean < 50 || avgMean > 210) exposureScore = 0.7

    const quality = Math.round((blurScore * 0.6 + exposureScore * 0.4) * 100) / 100

    return {
      score: quality,
      issues
    }
  } catch {
    // Return middle score if analysis fails
    return { score: 0.5, issues: ['analysis_error'] }
  }
}

export function getQualityStats(): {
  excellent: number
  good: number
  fair: number
  poor: number
} {
  const db = getDb()
  const result = db.prepare(`
    SELECT
      COUNT(CASE WHEN quality_score >= 0.8 THEN 1 END) as excellent,
      COUNT(CASE WHEN quality_score >= 0.6 AND quality_score < 0.8 THEN 1 END) as good,
      COUNT(CASE WHEN quality_score >= 0.35 AND quality_score < 0.6 THEN 1 END) as fair,
      COUNT(CASE WHEN quality_score < 0.35 THEN 1 END) as poor
    FROM photos WHERE quality_score IS NOT NULL
  `).get() as { excellent: number; good: number; fair: number; poor: number } | undefined

  return result || { excellent: 0, good: 0, fair: 0, poor: 0 }
}
