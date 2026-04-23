import fs from 'fs/promises'

export interface VllmConfig {
  baseUrl: string
  embeddingModel: string
  visionModel: string
}

const DEFAULT_CONFIG: VllmConfig = {
  baseUrl: 'http://localhost:11434',
  embeddingModel: 'nomic-embed-text',
  visionModel: 'gemma4:26b'
}

let config: VllmConfig = { ...DEFAULT_CONFIG }

export function setVllmConfig(c: Partial<VllmConfig>): void {
  config = { ...config, ...c }
}

export function getVllmConfig(): VllmConfig {
  return { ...config }
}

export async function checkVllmHealth(): Promise<{ connected: boolean; models: string[]; error: string | null }> {
  try {
    const res = await fetch(`${config.baseUrl}/api/tags`, {
      signal: AbortSignal.timeout(3000)
    })
    if (!res.ok) return { connected: false, models: [], error: `HTTP ${res.status}` }
    const json = await res.json()
    const models: string[] = (json.models ?? []).map((m: { name: string }) => m.name)
    return { connected: true, models, error: null }
  } catch (err: unknown) {
    return { connected: false, models: [], error: String(err) }
  }
}

// Embed text using nomic-embed-text (or any Ollama embedding model)
export async function getTextEmbedding(text: string): Promise<Float32Array | null> {
  try {
    // Try OpenAI-compat endpoint first (works with nomic-embed-text in Ollama)
    const res = await fetch(`${config.baseUrl}/v1/embeddings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: config.embeddingModel, input: text }),
      signal: AbortSignal.timeout(15000)
    })

    if (res.ok) {
      const json = await res.json()
      const embedding = json.data?.[0]?.embedding
      if (embedding) return new Float32Array(embedding)
    }

    // Fall back to Ollama native API
    const res2 = await fetch(`${config.baseUrl}/api/embeddings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: config.embeddingModel, prompt: text }),
      signal: AbortSignal.timeout(15000)
    })
    if (!res2.ok) return null
    const json2 = await res2.json()
    const emb2 = json2.embedding
    if (!emb2) return null
    return new Float32Array(emb2)
  } catch {
    return null
  }
}

// Caption an image with the vision model, then embed the caption
// This gives consistent text-space embeddings for semantic search
export async function getImageEmbedding(imagePath: string): Promise<Float32Array | null> {
  const caption = await captionImage(imagePath)
  if (!caption) return null
  return getTextEmbedding(caption)
}

export async function captionImage(imagePath: string): Promise<string | null> {
  try {
    const b64 = await fs.readFile(imagePath, 'base64')
    const mimeType = imagePath.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg'

    const res = await fetch(`${config.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: config.visionModel,
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'image_url',
                image_url: { url: `data:${mimeType};base64,${b64}` }
              },
              {
                type: 'text',
                text: 'Describe this photo in 8-12 keywords separated by commas. Include: scene type, main subjects, mood, time of day, colors, and any notable features. Be concise and specific.'
              }
            ]
          }
        ],
        max_tokens: 150,
        temperature: 0.3
      }),
      signal: AbortSignal.timeout(60000)
    })

    if (!res.ok) return null
    const json = await res.json()
    return json.choices?.[0]?.message?.content ?? null
  } catch {
    return null
  }
}

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    normA += a[i] * a[i]
    normB += b[i] * b[i]
  }
  if (normA === 0 || normB === 0) return 0
  return dot / (Math.sqrt(normA) * Math.sqrt(normB))
}
