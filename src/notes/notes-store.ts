import type { NoteT } from './notes-data'

// The note list is kept in localStorage so it shows at
// once. Each note's content is in IndexedDB.
const notesStorageKey = 'lexicon.notes'

export const loadNoteRecords = (): NoteT[] | null => {
	const savedText = localStorage.getItem(notesStorageKey)
	if (!savedText) return null

	try {
		return JSON.parse(savedText) as NoteT[]
	} catch {
		return null
	}
}

export const saveNoteRecords = (notes: NoteT[]) => {
	localStorage.setItem(notesStorageKey, JSON.stringify(notes))
}
