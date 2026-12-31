import { listMediaIds } from '../media/media-files'
import { copyNoteMedia } from '../media/media-store'
import { checkCanSyncMedia, findMediaRecord } from '../media/media-sync'
import { accountState, getIsSignedIn } from '../sync/account-state.svelte'
import { callApi, readApiError } from '../sync/api-client'
import { registerNoteInBackground, waitForRegistration } from '../sync/sync-runner'
import { convertHtmlToText, forgetNoteDoc, loadNoteDoc, readNoteContent } from './note-docs'
import type { NoteT } from './notes-data'
import {
	closeNote,
	closeOverlays,
	createNote,
	getCurrentNote,
	getNoteById,
	openNote,
	removeNoteRecord
} from './notes-state.svelte'

// Actions that change a note on this device and, when
// signed in, on the server too.

const getOwnerEmail = (): string => {
	return accountState.user?.email ?? ''
}

const creationState = { isCreating: false }

// Opening a note's storage takes a moment on a phone, so
// taps that land while one is being made are ignored.
// Without this, each extra tap made another empty note.
export const startNewNote = async () => {
	if (creationState.isCreating) return
	creationState.isCreating = true

	try {
		const note = await createNote({ title: '', bodyHtml: '<p><br></p>', tags: [], isPinned: false, ownerEmail: getOwnerEmail() })
		openNote(note.id)
		registerNoteInBackground(note)
	} finally {
		creationState.isCreating = false
	}
}

export const duplicateCurrentNote = async (): Promise<boolean> => {
	const note = getCurrentNote()
	if (!note) return false
	const doc = await loadNoteDoc(note.id)
	const content = readNoteContent(doc)
	const copyTitle = `${content.title} copy`
	const copy = await createNote({ title: copyTitle, bodyHtml: content.bodyHtml, tags: content.tags, isPinned: false, ownerEmail: getOwnerEmail() })
	await copyMediaToNote(note, copy.id, content.bodyHtml)
	registerNoteInBackground(copy)
	return true
}

// The copy shows the same files, so it gets its own copy
// of each. Ones only on the server are fetched first.
const copyMediaToNote = async (note: NoteT, copyId: string, bodyHtml: string) => {
	const mediaIds = listMediaIds(bodyHtml)
	const canDownload = checkCanSyncMedia(note.isOnServer)
	await Promise.all(mediaIds.map((mediaId) => findMediaRecord(note.id, mediaId, canDownload).catch(() => undefined)))
	await copyNoteMedia(note.id, copyId, mediaIds)
}

const savePinOnServer = async (note: NoteT) => {
	const shouldSave = getIsSignedIn() && note.isOnServer
	if (shouldSave) await callApi('PATCH', `/notes/${note.id}`, { isPinned: note.isPinned })
}

export const setCurrentPinned = (isPinned: boolean) => {
	const note = getCurrentNote()
	if (!note) return
	note.isPinned = isPinned
	void savePinOnServer(note)
}

export const toggleCurrentPin = () => {
	const note = getCurrentNote()
	if (note) setCurrentPinned(!note.isPinned)
	closeOverlays()
}

type DeleteOutcomeT = { isDone: boolean; message: string }

// The owner deletes a synced note for everyone. Anyone
// else leaves it. The server goes first, so a note never
// vanishes here while it lives on there.
export const deleteCurrentNote = async (): Promise<DeleteOutcomeT> => {
	const note = getCurrentNote()
	if (!note) return { isDone: false, message: '' }
	const isOwner = note.role === 'owner'
	const doneMessage = isOwner ? 'Note deleted' : 'You left the note'
	const needsServer = note.isOnServer && getIsSignedIn()

	if (needsServer) {
		const result = await callApi('DELETE', `/notes/${note.id}`)
		if (!result.isOk) return { isDone: false, message: readApiError(result) }
	}

	removeNoteRecord(note.id)
	await forgetNoteDoc(note.id)
	return { isDone: true, message: doneMessage }
}

// Blocks that count as content even with no words.
const embedPattern = /<(img|audio|video|iframe|hr|lexicon-media)\b/i

const checkIsNoteEmpty = async (noteId: string): Promise<boolean> => {
	const doc = await loadNoteDoc(noteId)
	const content = readNoteContent(doc)
	const hasTitle = content.title.trim() !== ''
	if (hasTitle) return false
	const hasText = convertHtmlToText(content.bodyHtml) !== ''
	if (hasText) return false
	const hasEmbed = embedPattern.test(content.bodyHtml)
	return !hasEmbed
}

// A note you own that's still empty when you leave it is
// thrown away, here and on the server.
const discardIfEmpty = async (noteId: string) => {
	const note = getNoteById(noteId)
	if (!note) return
	const isOwner = note.role === 'owner'
	if (!isOwner) return
	const isEmpty = await checkIsNoteEmpty(noteId)
	if (!isEmpty) return

	await waitForRegistration(noteId)
	const needsServer = note.isOnServer && getIsSignedIn()
	if (needsServer) await callApi('DELETE', `/notes/${noteId}`)
	removeNoteRecord(noteId)
	await forgetNoteDoc(noteId)
}

export const closeCurrentNote = async () => {
	const note = getCurrentNote()
	closeNote()
	if (note) await discardIfEmpty(note.id)
}
