import { v4 as uuidv4 } from 'uuid'
import { getDb, getAllEmbeddings } from '../db/queries'
import { cosineSimilarity } from './vllm-client'

const DUPLICATE_THRESHOLD = 0.97   // cosine similarity ≥ this = duplicate
const NEAR_DUPLICATE_THRESHOLD = 0.92  // ≥ this = visually very similar

export interface DuplicateGroup {
  groupId: string
  photoIds: string[]
  similarity: number
  kind: 'exact' | 'near'
}

/** Union-Find for grouping */
class UnionFind {
  private parent: Map<string, string> = new Map()

  find(id: string): string {
    if (!this.parent.has(id)) this.parent.set(id, id)
    let root = id
    while (this.parent.get(root) !== root) root = this.parent.get(root)!
    // Path compression
    let cur = id
    while (cur !== root) {
      const next = this.parent.get(cur)!
      this.parent.set(cur, root)
      cur = next
    }
    return root
  }

  union(a: string, b: string): void {
    const ra = this.find(a)
    const rb = this.find(b)
    if (ra !== rb) this.parent.set(ra, rb)
  }

  groups(): Map<string, string[]> {
    const g = new Map<string, string[]>()
    for (const id of this.parent.keys()) {
      const root = this.find(id)
      if (!g.has(root)) g.set(root, [])
      g.get(root)!.push(id)
    }
    return g
  }
}

export async function detectDuplicates(
  onProgress: (done: number, total: number) => void
): Promise<DuplicateGroup[]> {
  const db = getDb()
  const rows = getAllEmbeddings()

  if (rows.length < 2) return []

  const vecs: { id: string; vec: Float32Array }[] = rows.map((r) => ({
    id: r.id,
    vec: new Float32Array(r.clip_embedding.buffer, r.clip_embedding.byteOffset, r.clip_embedding.byteLength / 4)
  }))

  const uf = new UnionFind()
  const similarityMap = new Map<string, number>()
  let done = 0
  const total = vecs.length

  // O(n²) comparison — acceptable up to ~10K photos
  for (let i = 0; i < vecs.length; i++) {
    for (let j = i + 1; j < vecs.length; j++) {
      const sim = cosineSimilarity(vecs[i].vec, vecs[j].vec)
      if (sim >= NEAR_DUPLICATE_THRESHOLD) {
        uf.union(vecs[i].id, vecs[j].id)
        const key = [vecs[i].id, vecs[j].id].sort().join('|')
        similarityMap.set(key, Math.max(similarityMap.get(key) ?? 0, sim))
      }
    }
    onProgress(++done, total)
  }

  // Clear old duplicate groups
  db.prepare("UPDATE photos SET duplicate_group_id = NULL").run()

  const groups: DuplicateGroup[] = []
  const updateStmt = db.prepare('UPDATE photos SET duplicate_group_id = ? WHERE id = ?')

  for (const [, members] of uf.groups()) {
    if (members.length < 2) continue

    const groupId = `dup-${uuidv4()}`
    // Compute average pairwise similarity for this group
    let simSum = 0; let simCount = 0
    for (let i = 0; i < members.length; i++) {
      for (let j = i + 1; j < members.length; j++) {
        const key = [members[i], members[j]].sort().join('|')
        if (similarityMap.has(key)) { simSum += similarityMap.get(key)!; simCount++ }
      }
    }
    const avgSim = simCount > 0 ? simSum / simCount : NEAR_DUPLICATE_THRESHOLD
    const kind = avgSim >= DUPLICATE_THRESHOLD ? 'exact' : 'near'

    const tx = db.transaction(() => {
      for (const id of members) updateStmt.run(groupId, id)
    })
    tx()

    groups.push({ groupId, photoIds: members, similarity: avgSim, kind })
  }

  return groups
}

export function getDuplicateGroups(): DuplicateGroup[] {
  const db = getDb()
  const rows = db.prepare(
    `SELECT duplicate_group_id, GROUP_CONCAT(id) as ids
     FROM photos WHERE duplicate_group_id IS NOT NULL
     GROUP BY duplicate_group_id`
  ).all() as { duplicate_group_id: string; ids: string }[]

  return rows.map((r) => ({
    groupId: r.duplicate_group_id,
    photoIds: r.ids.split(','),
    similarity: NEAR_DUPLICATE_THRESHOLD,
    kind: 'near' as const
  }))
}
