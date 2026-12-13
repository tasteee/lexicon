import { createSeedNotes } from './notes-data'
import type { NoteT } from './notes-data'

export const allTagsLabel = 'All'

const maxPreviewLength = 90
const emptyPreview = 'No text yet'

export type ScreenT = 'list' | 'editor'
export type BarModeT = 'resting' | 'selection'
export type BarRowT = 'none' | 'weight' | 'color' | 'link'
export type OverlayT = 'none' | 'settings' | 'delete'
export type ThemeNameT = 'light' | 'dark'

type NotesStateT = {
	notes: NoteT[]
	searchText: string
	selectedTag: string
	currentNoteId: string
	screen: ScreenT
	theme: ThemeNameT
	barMode: BarModeT
	barRow: BarRowT
	overlay: OverlayT
	nextNoteNumber: number
}

const seedNotes = createSeedNotes()

// Holds everything the screens share. Components read
// the fields through the getters below and change them
// through the actions, and Svelte tracks the rest.
export const notesState = $state<NotesStateT>({
	notes: seedNotes,
	searchText: '',
	selectedTag: allTagsLabel,
	currentNoteId: '',
	screen: 'list',
	theme: 'dark',
	barMode: 'resting',
	barRow: 'none',
	overlay: 'none',
	nextNoteNumber: seedNotes.length + 1
})

// ---------- getters ----------

export const getCurrentNote = (): NoteT | undefined => {
	return notesState.notes.find((note) => note.id === notesState.currentNoteId)
}

export const getTags = (): string[] => {
	const noteTags = notesState.notes.flatMap((note) => note.tags)
	const uniqueTags = [...new Set(noteTags)]
	return [allTagsLabel, ...uniqueTags]
}

const checkMatchesTag = (note: NoteT): boolean => {
	const isShowingAllTags = notesState.selectedTag === allTagsLabel
	if (isShowingAllTags) return true
	return note.tags.includes(notesState.selectedTag)
}

const checkMatchesSearch = (note: NoteT): boolean => {
	const searchableText = `${note.title} ${note.preview}`.toLowerCase()
	const searchQuery = notesState.searchText.trim().toLowerCase()
	return searchableText.includes(searchQuery)
}

export const getVisibleNotes = (): NoteT[] => {
	return notesState.notes.filter((note) => {
		const matchesTag = checkMatchesTag(note)
		const matchesSearch = checkMatchesSearch(note)
		return matchesTag && matchesSearch
	})
}

export const getPinnedNotes = (): NoteT[] => {
	return getVisibleNotes().filter((note) => note.isPinned)
}

export const getOtherNotes = (): NoteT[] => {
	return getVisibleNotes().filter((note) => !note.isPinned)
}

// ---------- list actions ----------

export const setSearchText = (searchText: string) => {
	notesState.searchText = searchText
}

// A tag chip that is tapped again turns off, which
// falls back to showing every note.
export const selectTag = (tag: string | undefined) => {
	notesState.selectedTag = tag ?? allTagsLabel
}

export const setTheme = (theme: ThemeNameT) => {
	notesState.theme = theme
}

// ---------- editor bar actions ----------

export const setBarMode = (mode: BarModeT) => {
	const isSameMode = notesState.barMode === mode
	if (isSameMode) return
	notesState.barMode = mode
	notesState.barRow = 'none'
}

export const toggleBarRow = (row: BarRowT) => {
	const isRowOpen = notesState.barRow === row
	notesState.barRow = isRowOpen ? 'none' : row
}

export const closeBarRow = () => {
	notesState.barRow = 'none'
}

// ---------- overlay actions ----------

export const openOverlay = (overlay: OverlayT) => {
	notesState.overlay = overlay
}

export const closeOverlays = () => {
	notesState.overlay = 'none'
}

// ---------- note actions ----------

export const openNote = (noteId: string) => {
	notesState.currentNoteId = noteId
	notesState.screen = 'editor'
}

const buildPreview = (bodyText: string): string => {
	const previewText = bodyText.trim().slice(0, maxPreviewLength)
	const hasText = previewText !== ''
	return hasText ? previewText : emptyPreview
}

// Saves the editor's content, then returns to the list.
export const closeNote = (bodyHtml: string, bodyText: string) => {
	const note = getCurrentNote()

	if (note) {
		note.bodyHtml = bodyHtml
		note.preview = buildPreview(bodyText)
	}

	setBarMode('resting')
	notesState.screen = 'list'
}

export const setNoteTitle = (title: string) => {
	const note = getCurrentNote()
	if (note) note.title = title
}

type NewNoteInputT = {
	title: string
	bodyHtml: string
	tags: string[]
	preview?: string
}

export const createNote = (input: NewNoteInputT): NoteT => {
	const id = `n${notesState.nextNoteNumber}`
	const preview = input.preview ?? emptyPreview
	notesState.nextNoteNumber += 1
	notesState.notes.unshift({ id, title: input.title, preview, date: 'Today', tags: input.tags, isPinned: false, bodyHtml: input.bodyHtml })
	return notesState.notes[0] as NoteT
}

export const startNewNote = () => {
	const note = createNote({ title: '', bodyHtml: '<p><br></p>', tags: [] })
	openNote(note.id)
}

export const setPinned = (isPinned: boolean) => {
	const note = getCurrentNote()
	if (note) note.isPinned = isPinned
}

export const togglePin = () => {
	const note = getCurrentNote()
	if (note) note.isPinned = !note.isPinned
	closeOverlays()
}

export const deleteCurrentNote = () => {
	const noteIndex = notesState.notes.findIndex((note) => note.id === notesState.currentNoteId)
	const hasNote = noteIndex >= 0
	if (hasNote) notesState.notes.splice(noteIndex, 1)
	notesState.currentNoteId = ''
	closeOverlays()
	setBarMode('resting')
	notesState.screen = 'list'
}
