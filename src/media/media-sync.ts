import { accountState, getIsSignedIn } from '../sync/account-state.svelte'
import { callApi } from '../sync/api-client'
import { apiUrl, isSyncConfigured } from '../sync/sync-config'
import { mediaChunkBytes } from './media-files'
import type { MediaKindT, MediaRecordT } from './media-store'
import { listNoteMedia, markMediaUploaded, readMediaRecord, saveMediaRecord, buildMediaKey } from './media-store'

// Sends a synced note's files to the server in 1 MB pieces
// and fetches them on other devices the same way. A file
// that's half sent picks up where it stopped.

type MediaInfoT = {
	kind: MediaKindT
	type: string
	name: string
	size: number
	chunkCount: number
	receivedChunks: number[]
	isComplete: boolean
}

type MediaInfoBodyT = { media: MediaInfoT }
type ChunkBodyT = { isComplete: boolean }

const mediaPath = (noteId: string, mediaId: string): string => `/notes/${noteId}/media/${mediaId}`

const sendChunk = async (path: string, bytes: Blob): Promise<boolean> => {
	const headers = { Authorization: `Bearer ${accountState.token}`, 'Content-Type': 'application/octet-stream' }

	try {
		const response = await fetch(`${apiUrl}${path}`, { method: 'POST', headers, body: bytes })
		return response.ok
	} catch {
		return false
	}
}

const fetchChunk = async (path: string): Promise<Blob | null> => {
	const headers = { Authorization: `Bearer ${accountState.token}` }

	try {
		const response = await fetch(`${apiUrl}${path}`, { headers })
		if (!response.ok) return null
		return await response.blob()
	} catch {
		return null
	}
}

const uploadsInFlight = new Map<string, Promise<boolean>>()

const sendFile = async (record: MediaRecordT): Promise<boolean> => {
	const path = mediaPath(record.noteId, record.mediaId)
	const info = { kind: record.kind, type: record.type, name: record.name, size: record.size }
	const startResult = await callApi<MediaInfoBodyT>('POST', path, info)
	if (!startResult.isOk) return false
	const media = startResult.body.media
	const received = new Set(media.receivedChunks)
	const chunkIndexes = Array.from({ length: media.chunkCount }, (_, index) => index)
	const missingIndexes = chunkIndexes.filter((index) => !received.has(index))

	for (const index of missingIndexes) {
		const start = index * mediaChunkBytes
		const piece = record.blob.slice(start, start + mediaChunkBytes)
		const isSent = await sendChunk(`${path}/${index}`, piece)
		if (!isSent) return false
	}

	await markMediaUploaded(record.noteId, record.mediaId)
	return true
}

// One upload per file at a time, however often it's asked.
export const uploadMedia = (record: MediaRecordT): Promise<boolean> => {
	const running = uploadsInFlight.get(record.key)
	if (running) return running
	const upload = sendFile(record).catch(() => false)
	uploadsInFlight.set(record.key, upload)
	void upload.finally(() => uploadsInFlight.delete(record.key))
	return upload
}

export const checkCanSyncMedia = (isNoteOnServer: boolean): boolean => {
	return isSyncConfigured && getIsSignedIn() && isNoteOnServer
}

// Sends every file of the note that the server lacks.
export const uploadPendingMedia = async (noteId: string): Promise<boolean> => {
	const records = await listNoteMedia(noteId)
	const pendingRecords = records.filter((record) => !record.isUploaded)
	const outcomes = await Promise.all(pendingRecords.map(uploadMedia))
	return outcomes.every((outcome) => outcome)
}

const downloadsInFlight = new Map<string, Promise<MediaRecordT | undefined>>()

const fetchFile = async (noteId: string, mediaId: string): Promise<MediaRecordT | undefined> => {
	const path = mediaPath(noteId, mediaId)
	const infoResult = await callApi<MediaInfoBodyT>('GET', path)
	if (!infoResult.isOk) return undefined
	const media = infoResult.body.media
	if (!media.isComplete) return undefined
	const pieces: Blob[] = []

	for (const index of Array.from({ length: media.chunkCount }, (_, chunkIndex) => chunkIndex)) {
		const piece = await fetchChunk(`${path}/${index}`)
		if (!piece) return undefined
		pieces.push(piece)
	}

	const blob = new Blob(pieces, { type: media.type })
	const key = buildMediaKey(noteId, mediaId)
	const record: MediaRecordT = { key, noteId, mediaId, kind: media.kind, type: media.type, name: media.name, size: media.size, blob, isUploaded: true }
	await saveMediaRecord(record)
	return record
}

// Fetches a file another device put in the note, and keeps
// it here so it opens offline from then on.
export const downloadMedia = (noteId: string, mediaId: string): Promise<MediaRecordT | undefined> => {
	const key = buildMediaKey(noteId, mediaId)
	const running = downloadsInFlight.get(key)
	if (running) return running
	const download = fetchFile(noteId, mediaId).catch(() => undefined)
	downloadsInFlight.set(key, download)
	void download.finally(() => downloadsInFlight.delete(key))
	return download
}

// The copy of a file on this device, fetched first if
// only the server has it.
export const findMediaRecord = async (noteId: string, mediaId: string, canDownload: boolean): Promise<MediaRecordT | undefined> => {
	const savedRecord = await readMediaRecord(noteId, mediaId)
	if (savedRecord) return savedRecord
	if (!canDownload) return undefined
	return downloadMedia(noteId, mediaId)
}

// Files that weren't here yet try again after each sync.
export const mediaRetryEvent = 'lexicon-media-retry'

export const announceMediaRetry = () => {
	window.dispatchEvent(new Event(mediaRetryEvent))
}
