import type * as Y from 'yjs'
import { fillNoteDoc, loadNoteDoc, readNoteSummary, setDocChangeListener, touchNoteDoc } from './note-docs'
import type { NoteContentT } from './note-docs'
import type { NoteMemberT, NoteRoleT, NoteT } from './notes-data'
import { loadNoteRecords, saveNoteRecords } from './notes-store'
import { accountState } from '../sync/account-state.svelte'

export const allTagsLabel = 'All'

const emptyPreview = 'No text yet'

export type ScreenT = 'list' | 'editor'
export type BarModeT = 'resting' | 'selection'
export type BarRowT = 'none' | 'weight' | 'color' | 'link'
export type OverlayT = 'none' | 'settings' | 'delete' | 'share' | 'account'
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
}

// Sample notes from earlier builds that never reached the
// server. They aren't the person's, so they're dropped.
const oldSampleTitles = new Set(['Studio day plan', 'Chorus ideas', 'Groceries', 'App ideas', 'Books to read'])

const checkIsOldSample = (note: NoteT): boolean => {
	const isLocalOnly = !note.isOnServer && note.ownerEmail === ''
	return isLocalOnly && oldSampleTitles.has(note.title)
}

// Notes saved by earlier builds lack the sharing and
// last-edit fields, so they start out empty.
const fillMissingFields = (note: NoteT): NoteT => {
	return {
		...note,
		members: note.members ?? [],
		updatedByName: note.updatedByName ?? '',
		updatedByEmail: note.updatedByEmail ?? ''
	}
}

const loadedNotes = (loadNoteRecords() ?? []).map(fillMissingFields)
const savedNotes = loadedNotes.filter((note) => !checkIsOldSample(note))

// Holds everything the screens share. Components read
// the fields through the getters below and change them
// through the actions, and Svelte tracks the rest.
export const notesState = $state<NotesStateT>({
	notes: savedNotes,
	searchText: '',
	selectedTag: allTagsLabel,
	currentNoteId: '',
	screen: 'list',
	theme: 'dark',
	barMode: 'resting',
	barRow: 'none',
	overlay: 'none'
})

// Saves the list whenever any note in it changes.
$effect.root(() => {
	$effect(() => {
		saveNoteRecords($state.snapshot(notesState.notes))
	})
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

const compareNewestFirst = (first: NoteT, second: NoteT): number => {
	return second.updatedAt - first.updatedAt
}

export const getHasAnyNotes = (): boolean => {
	return notesState.notes.length > 0
}

export const getVisibleNotes = (): NoteT[] => {
	const matchingNotes = notesState.notes.filter((note) => {
		const matchesTag = checkMatchesTag(note)
		const matchesSearch = checkMatchesSearch(note)
		return matchesTag && matchesSearch
	})

	return matchingNotes.sort(compareNewestFirst)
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

export const getNoteById = (noteId: string): NoteT | undefined => {
	return notesState.notes.find((note) => note.id === noteId)
}

export const openNote = (noteId: string) => {
	notesState.currentNoteId = noteId
	notesState.screen = 'editor'
}

export const closeNote = () => {
	setBarMode('resting')
	notesState.screen = 'list'
}

const applySummary = (note: NoteT, doc: Y.Doc) => {
	const summary = readNoteSummary(doc)
	const hasPreview = summary.preview !== ''
	note.title = summary.title
	note.preview = hasPreview ? summary.preview : emptyPreview
	note.tags = summary.tags
	const isNewestEdit = summary.updatedAt >= note.updatedAt
	note.updatedAt = Math.max(note.updatedAt, summary.updatedAt)
	if (!isNewestEdit) return
	note.updatedByName = summary.updatedByName
	note.updatedByEmail = summary.updatedByEmail
}

const pendingRefreshes = new Set<string>()

// Coalesces bursts of edits into one list update a frame.
const scheduleRefresh = (noteId: string, doc: Y.Doc) => {
	const isPending = pendingRefreshes.has(noteId)
	if (isPending) return
	pendingRefreshes.add(noteId)

	requestAnimationFrame(() => {
		pendingRefreshes.delete(noteId)
		const note = getNoteById(noteId)
		if (note) applySummary(note, doc)
	})
}

const getEditorPerson = () => {
	const user = accountState.user
	return { name: user?.name ?? '', email: user?.email ?? '' }
}

setDocChangeListener((noteId, doc, isLocal) => {
	if (isLocal) touchNoteDoc(doc, getEditorPerson())
	scheduleRefresh(noteId, doc)
})

type NewNoteInputT = NoteContentT & {
	isPinned: boolean
	ownerEmail: string
}

// Makes a note on this device. Syncing it to the server
// is up to the caller.
export const createNote = async (input: NewNoteInputT): Promise<NoteT> => {
	const id = crypto.randomUUID()
	const doc = await loadNoteDoc(id)
	fillNoteDoc(doc, input)

	const note: NoteT = {
		id,
		title: input.title,
		preview: emptyPreview,
		updatedAt: Date.now(),
		tags: input.tags,
		isPinned: input.isPinned,
		role: 'owner',
		ownerEmail: input.ownerEmail,
		isOnServer: false,
		members: [],
		updatedByName: '',
		updatedByEmail: ''
	}

	notesState.notes.unshift(note)
	const savedNote = notesState.notes[0] as NoteT
	applySummary(savedNote, doc)
	return savedNote
}

type ServerNoteInputT = {
	id: string
	role: NoteRoleT
	ownerEmail: string
	isPinned: boolean
	members?: NoteMemberT[]
}

// Adds a note that someone shared, before its content has
// arrived. The next sync fills in the title and preview.
export const addServerNote = (input: ServerNoteInputT): NoteT => {
	const note: NoteT = {
		id: input.id,
		title: '',
		preview: 'Loading…',
		updatedAt: 0,
		tags: [],
		isPinned: input.isPinned,
		role: input.role,
		ownerEmail: input.ownerEmail,
		isOnServer: true,
		members: input.members ?? [],
		updatedByName: '',
		updatedByEmail: ''
	}

	notesState.notes.push(note)
	return notesState.notes[notesState.notes.length - 1] as NoteT
}

export const refreshNoteFromDoc = (noteId: string, doc: Y.Doc) => {
	const note = getNoteById(noteId)
	if (note) applySummary(note, doc)
}

export const removeNoteRecord = (noteId: string) => {
	const noteIndex = notesState.notes.findIndex((note) => note.id === noteId)
	const hasNote = noteIndex >= 0
	if (hasNote) notesState.notes.splice(noteIndex, 1)
	const isCurrent = notesState.currentNoteId === noteId
	if (!isCurrent) return
	notesState.currentNoteId = ''
	closeOverlays()
	closeNote()
}
