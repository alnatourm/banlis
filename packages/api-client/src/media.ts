import type { BanlisClient } from './index'

export const BANLIS_MEDIA_BUCKET = 'banlis-media' as const
export const BANLIS_MEDIA_MAX_BYTES = 5 * 1024 * 1024 // 5 MiB (matches 0003 migration)
export const BANLIS_MEDIA_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const

export type BanlisMediaMimeType = (typeof BANLIS_MEDIA_MIME_TYPES)[number]

const MIME_TO_EXT: Record<BanlisMediaMimeType, 'jpg' | 'png' | 'webp'> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

export type MediaPathTarget =
  | {
      kind: 'merchant-logo' | 'merchant-cover'
      merchantId: string
      mimeType: BanlisMediaMimeType
      version?: string | undefined
    }
  | {
      kind: 'menu-item'
      branchId: string
      itemId: string
      mimeType: BanlisMediaMimeType
      version?: string | undefined
    }

function assertSegment(value: string, label: string): string {
  const clean = value.trim()
  if (
    !clean ||
    clean === '.' ||
    clean === '..' ||
    clean.includes('/') ||
    clean.includes('\\') ||
    clean.includes('..')
  ) {
    throw new Error(`Invalid ${label} for media path`)
  }
  return clean
}

export function isSupportedMediaMimeType(
  mimeType: string,
): mimeType is BanlisMediaMimeType {
  return (BANLIS_MEDIA_MIME_TYPES as readonly string[]).includes(mimeType)
}

export function validateMediaFile(file: {
  size: number
  type: string
}): asserts file is { size: number; type: BanlisMediaMimeType } {
  if (!isSupportedMediaMimeType(file.type)) {
    throw new Error(
      `Unsupported media type "${file.type}". Allowed: ${BANLIS_MEDIA_MIME_TYPES.join(', ')}`,
    )
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    throw new Error('Media file cannot be empty')
  }
  if (file.size > BANLIS_MEDIA_MAX_BYTES) {
    throw new Error(
      `Media file exceeds maximum size of ${BANLIS_MEDIA_MAX_BYTES} bytes (5 MB)`,
    )
  }
}

export function buildMediaPath(target: MediaPathTarget): string {
  if (!isSupportedMediaMimeType(target.mimeType)) {
    throw new Error(`Unsupported media type "${target.mimeType}"`)
  }
  const ext = MIME_TO_EXT[target.mimeType]
  const version = assertSegment(
    target.version ?? crypto.randomUUID(),
    'version',
  )

  if (target.kind === 'menu-item') {
    const branchId = assertSegment(target.branchId, 'branchId')
    const itemId = assertSegment(target.itemId, 'itemId')
    return `branches/${branchId}/menu-items/${itemId}/${version}.${ext}`
  }

  const merchantId = assertSegment(target.merchantId, 'merchantId')
  const slot = target.kind === 'merchant-logo' ? 'logo' : 'cover'
  return `merchants/${merchantId}/${slot}-${version}.${ext}`
}

export function getMediaPublicUrl(db: BanlisClient, path: string): string {
  return db.storage.from(BANLIS_MEDIA_BUCKET).getPublicUrl(path).data.publicUrl
}

export type UploadMediaInput = (
  | {
      kind: 'merchant-logo' | 'merchant-cover'
      merchantId: string
      version?: string | undefined
    }
  | {
      kind: 'menu-item'
      branchId: string
      itemId: string
      version?: string | undefined
    }
) & {
  file: Blob | File | ArrayBuffer | ArrayBufferView
  mimeType?: string | undefined
  upsert?: boolean | undefined
  cacheControl?: string | undefined
}

export async function uploadMedia(
  db: BanlisClient,
  input: UploadMediaInput,
): Promise<{ path: string; publicUrl: string }> {
  const inferredType =
    input.mimeType ??
    (typeof Blob !== 'undefined' && input.file instanceof Blob
      ? input.file.type
      : '')
  const size =
    typeof Blob !== 'undefined' && input.file instanceof Blob
      ? input.file.size
      : input.file instanceof ArrayBuffer
        ? input.file.byteLength
        : ArrayBuffer.isView(input.file)
          ? input.file.byteLength
          : 0

  const candidate = { size, type: inferredType }
  validateMediaFile(candidate)

  const path = buildMediaPath(
    input.kind === 'menu-item'
      ? {
          kind: 'menu-item',
          branchId: input.branchId,
          itemId: input.itemId,
          mimeType: candidate.type,
          version: input.version,
        }
      : {
          kind: input.kind,
          merchantId: input.merchantId,
          mimeType: candidate.type,
          version: input.version,
        },
  )

  const { error } = await db.storage
    .from(BANLIS_MEDIA_BUCKET)
    .upload(path, input.file, {
      contentType: candidate.type,
      upsert: input.upsert ?? true,
      cacheControl: input.cacheControl ?? '3600',
    })

  if (error) throw error

  return {
    path,
    publicUrl: getMediaPublicUrl(db, path),
  }
}

export async function removeMedia(
  db: BanlisClient,
  paths: string[],
): Promise<void> {
  if (!paths.length) return
  const { error } = await db.storage.from(BANLIS_MEDIA_BUCKET).remove(paths)
  if (error) throw error
}
