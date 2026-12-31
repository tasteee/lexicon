// Files put into a note live here, on this device, apart
// from the note's text. The note body only names them, so
// the synced text stays small however big a file is.

const databaseName = 'lexicon-media'
const storeName = 'files'
const noteIndexName = 'noteId'

export type MediaKindT = 'image' | 'video' | 'audio'

export type MediaRecordT = {
	key: string
	noteId: string
	mediaId: string
	kind: MediaKindT
	type: string
	name: string
	size: number
	blob: Blob
	isUploaded: boolean
}

const databaseState: { opening: Promise<IDBDatabase> | null } = { opening: null }

const openDatabase = (): Promise<IDBDatabase> => {
	const opening = databaseState.opening
	if (opening) return opening

	const nextOpening = new Promise<IDBDatabase>((resolve, reject) => {
		const request = indexedDB.open(databaseName, 1)

		request.onupgradeneeded = () => {
			const store = request.result.createObjectStore(storeName, { keyPath: 'key' })
			store.createIndex(noteIndexName, 'noteId')
		}

		request.onsuccess = () => resolve(request.result)
		request.onerror = () => reject(request.error)
	})

	databaseState.opening = nextOpening
	return nextOpening
}

const waitForRequest = <ResultT>(request: IDBRequest<ResultT>): Promise<ResultT> => {
	return new Promise((resolve, reject) => {
		request.onsuccess = () => resolve(request.result)
		request.onerror = () => reject(request.error)
	})
}

const openStore = async (mode: IDBTransactionMode): Promise<IDBObjectStore> => {
	const database = await openDatabase()
	return database.transaction(storeName, mode).objectStore(storeName)
}

export const buildMediaKey = (noteId: string, mediaId: string): string => `${noteId}/${mediaId}`

export const saveMediaRecord = async (record: MediaRecordT) => {
	const store = await openStore('readwrite')
	await waitForRequest(store.put(record))
}

export const readMediaRecord = async (noteId: string, mediaId: string): Promise<MediaRecordT | undefined> => {
	const store = await openStore('readonly')
	const record = await waitForRequest(store.get(buildMediaKey(noteId, mediaId)))
	return record as MediaRecordT | undefined
}

export const listNoteMedia = async (noteId: string): Promise<MediaRecordT[]> => {
	const store = await openStore('readonly')
	const records = await waitForRequest(store.index(noteIndexName).getAll(noteId))
	return records as MediaRecordT[]
}

export const markMediaUploaded = async (noteId: string, mediaId: string) => {
	const record = await readMediaRecord(noteId, mediaId)
	if (!record) return
	await saveMediaRecord({ ...record, isUploaded: true })
}

// Wipes every file of a note from this device.
export const forgetNoteMedia = async (noteId: string) => {
	const records = await listNoteMedia(noteId)
	const store = await openStore('readwrite')
	await Promise.all(records.map((record) => waitForRequest(store.delete(record.key))))
}

// A copied note gets its own copy of each file it shows,
// so deleting the first note leaves the copy whole.
export const copyNoteMedia = async (fromNoteId: string, toNoteId: string, mediaIds: string[]) => {
	const records = await Promise.all(mediaIds.map((mediaId) => readMediaRecord(fromNoteId, mediaId)))

	for (const record of records) {
		if (!record) continue
		const key = buildMediaKey(toNoteId, record.mediaId)
		await saveMediaRecord({ ...record, key, noteId: toNoteId, isUploaded: false })
	}
}
