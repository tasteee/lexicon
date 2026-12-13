import { accountState, getIsSignedIn } from '../sync/account-state.svelte'
import { callApi, readApiError } from '../sync/api-client'
import { registerNoteInBackground } from '../sync/sync-runner'
import { forgetNoteDoc, loadNoteDoc, readNoteContent } from './note-docs'
import { createSeedNotes } from './notes-data'
import type { NoteT } from './notes-data'
import {
	closeOverlays,
	createNote,
	getCurrentNote,
	isFirstVisit,
	openNote,
	removeNoteRecord
} from './notes-state.svelte'

// Actions that change a note on this device and, when
// signed in, on the server too.

const getOwnerEmail = (): string => {
	return accountState.user?.email ?? ''
}

export const addSeedNotesOnFirstVisit = async () => {
	if (!isFirstVisit) return
	const seedNotes = createSeedNotes().reverse()

	for (const seedNote of seedNotes) {
		await createNote({ ...seedNote, ownerEmail: '' })
	}
}

export const startNewNote = async () => {
	const note = await createNote({ title: '', bodyHtml: '<p><br></p>', tags: [], isPinned: false, ownerEmail: getOwnerEmail() })
	openNote(note.id)
	registerNoteInBackground(note)
}

export const duplicateCurrentNote = async (): Promise<boolean> => {
	const note = getCurrentNote()
	if (!note) return false
	const doc = await loadNoteDoc(note.id)
	const content = readNoteContent(doc)
	const copyTitle = `${content.title} copy`
	const copy = await createNote({ title: copyTitle, bodyHtml: content.bodyHtml, tags: content.tags, isPinned: false, ownerEmail: getOwnerEmail() })
	registerNoteInBackground(copy)
	return true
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
