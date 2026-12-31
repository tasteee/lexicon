import type { EditorT } from '../notes/notes-editor'
import { getNoteById } from '../notes/notes-state.svelte'
import { buildMediaElement, checkMediaFile, createMediaId } from './media-files'
import type { MediaRecordT } from './media-store'
import { buildMediaKey, saveMediaRecord } from './media-store'
import { checkCanSyncMedia, uploadMedia } from './media-sync'

export type AddFilesOutcomeT = {
	addedCount: number
	messages: string[]
}

const buildRecord = (noteId: string, file: File, kind: MediaRecordT['kind']): MediaRecordT => {
	const mediaId = createMediaId()
	const key = buildMediaKey(noteId, mediaId)
	return { key, noteId, mediaId, kind, type: file.type, name: file.name, size: file.size, blob: file, isUploaded: false }
}

// Saves each file on this device, puts it in the note at
// the caret, and sends it to the server when the note
// syncs. Files that can't go in come back as messages.
export const addFilesToNote = async (editor: EditorT, noteId: string, files: File[]): Promise<AddFilesOutcomeT> => {
	const messages: string[] = []
	const records: MediaRecordT[] = []

	for (const file of files) {
		const check = checkMediaFile(file)
		if (!check.isOk) messages.push(check.message)
		if (!check.isOk) continue
		const record = buildRecord(noteId, file, check.kind)

		try {
			await saveMediaRecord(record)
			records.push(record)
		} catch {
			messages.push(`${file.name} couldn't be saved. This device may be out of space.`)
		}
	}

	const elements = records.map((record) => buildMediaElement(record))
	editor.insertMedia(elements)
	const note = getNoteById(noteId)
	const canSync = checkCanSyncMedia(note?.isOnServer === true)
	if (canSync) for (const record of records) void uploadMedia(record)
	return { addedCount: records.length, messages }
}
