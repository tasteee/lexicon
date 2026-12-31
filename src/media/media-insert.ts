import type { EditorT } from '../notes/notes-editor'
import { getNoteById, notesState } from '../notes/notes-state.svelte'
import { buildMediaElement, checkFinalSize, checkMediaFile, createMediaId } from './media-files'
import { hideMediaProgress, showMediaProgress } from './media-progress.svelte'
import { shrinkMediaFile } from './media-shrink'
import type { MediaKindT, MediaRecordT } from './media-store'
import { buildMediaKey, saveMediaRecord } from './media-store'
import { checkCanSyncMedia, uploadMedia } from './media-sync'

export type AddFilesOutcomeT = {
	addedCount: number
	messages: string[]
}

const buildRecord = (noteId: string, file: File, kind: MediaKindT): MediaRecordT => {
	const mediaId = createMediaId()
	const key = buildMediaKey(noteId, mediaId)
	return { key, noteId, mediaId, kind, type: file.type, name: file.name, size: file.size, blob: file, isUploaded: false }
}

type PreparedT = { record: MediaRecordT } | { message: string }

const prepareFile = async (noteId: string, file: File): Promise<PreparedT> => {
	const check = checkMediaFile(file)
	if (!check.isOk) return { message: check.message }
	const verb = check.kind === 'image' ? 'Resizing' : 'Shrinking'
	const label = `${verb} ${file.name}`
	showMediaProgress(label, 0)
	const shrunkFile = await shrinkMediaFile(file, check.kind, (fraction) => showMediaProgress(label, fraction))
	const sizeProblem = checkFinalSize(shrunkFile)
	if (sizeProblem !== '') return { message: sizeProblem }
	const record = buildRecord(noteId, shrunkFile, check.kind)

	try {
		await saveMediaRecord(record)
		return { record }
	} catch {
		return { message: `${file.name} couldn't be saved. This device may be out of space.` }
	}
}

// One file at a time: each is shrunk if it's big, saved on
// this device, put in the note at the caret, and sent to
// the server when the note syncs. Files that can't go in
// come back as messages.
export const addFilesToNote = async (editor: EditorT, noteId: string, files: File[]): Promise<AddFilesOutcomeT> => {
	const messages: string[] = []
	const note = getNoteById(noteId)
	const canSync = checkCanSyncMedia(note?.isOnServer === true)
	const outcome = { addedCount: 0, messages }

	try {
		for (const file of files) {
			const prepared = await prepareFile(noteId, file)
			if ('message' in prepared) messages.push(prepared.message)
			if ('message' in prepared) continue
			// Shrinking takes a while, so the note may have been
			// closed or swapped for another one meanwhile.
			const isStillOpen = notesState.screen === 'editor' && notesState.currentNoteId === noteId
			if (!isStillOpen) messages.push(`${file.name} wasn't added because the note was closed`)
			if (!isStillOpen) break
			editor.insertMedia([buildMediaElement(prepared.record)])
			outcome.addedCount += 1
			if (canSync) void uploadMedia(prepared.record)
		}
	} finally {
		hideMediaProgress()
	}

	return outcome
}
