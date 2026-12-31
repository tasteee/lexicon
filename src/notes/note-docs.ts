import { IndexeddbPersistence } from 'y-indexeddb'
import * as Y from 'yjs'
import { forgetNoteMedia } from '../media/media-store'
import { localOrigin } from './text-binding'

// Every note is a Y.Doc saved in IndexedDB on this device.
// The title and body are Y.Text (the body holds HTML), and
// the meta map holds tags and the last edit time.

const databasePrefix = 'lexicon-note-'
const maxPreviewLength = 90
const touchIntervalMs = 60 * 1000

type NoteDocEntryT = {
	doc: Y.Doc
	persistence: IndexeddbPersistence
	whenLoaded: Promise<void>
}

export type NoteSummaryT = {
	title: string
	preview: string
	tags: string[]
	updatedAt: number
	updatedByName: string
	updatedByEmail: string
}

export type NoteEditorPersonT = {
	name: string
	email: string
}

export type NoteContentT = {
	title: string
	bodyHtml: string
	tags: string[]
}

type DocChangeListenerT = (noteId: string, doc: Y.Doc, isLocal: boolean) => void

const noteDocs = new Map<string, NoteDocEntryT>()
const listeners: { onChange: DocChangeListenerT } = { onChange: () => {} }

export const setDocChangeListener = (listener: DocChangeListenerT) => {
	listeners.onChange = listener
}

export const getTitleText = (doc: Y.Doc): Y.Text => doc.getText('title')
export const getBodyText = (doc: Y.Doc): Y.Text => doc.getText('body')
export const getMetaMap = (doc: Y.Doc): Y.Map<unknown> => doc.getMap('meta')

const openNoteDoc = (noteId: string): NoteDocEntryT => {
	const doc = new Y.Doc()
	const persistence = new IndexeddbPersistence(`${databasePrefix}${noteId}`, doc)
	const whenLoaded = persistence.whenSynced.then(() => undefined)

	doc.on('update', (_update: Uint8Array, origin: unknown) => {
		const isLocal = origin === localOrigin
		listeners.onChange(noteId, doc, isLocal)
	})

	return { doc, persistence, whenLoaded }
}

const getEntry = (noteId: string): NoteDocEntryT => {
	const savedEntry = noteDocs.get(noteId)
	if (savedEntry) return savedEntry
	const entry = openNoteDoc(noteId)
	noteDocs.set(noteId, entry)
	return entry
}

// Returns the note's doc once its saved copy is loaded.
export const loadNoteDoc = async (noteId: string): Promise<Y.Doc> => {
	const entry = getEntry(noteId)
	await entry.whenLoaded
	return entry.doc
}

export const fillNoteDoc = (doc: Y.Doc, content: NoteContentT) => {
	doc.transact(() => {
		getTitleText(doc).insert(0, content.title)
		getBodyText(doc).insert(0, content.bodyHtml)
		getMetaMap(doc).set('tags', content.tags)
		getMetaMap(doc).set('updatedAt', Date.now())
	}, localOrigin)
}

// Marks the note as just edited and by whom. The same
// person typing on marks it at most once a minute, so
// typing doesn't pile up history.
export const touchNoteDoc = (doc: Y.Doc, editor: NoteEditorPersonT) => {
	const metaMap = getMetaMap(doc)
	const lastTouchedAt = Number(metaMap.get('updatedAt') ?? 0)
	const isRecent = Date.now() - lastTouchedAt < touchIntervalMs
	const isSameEditor = metaMap.get('updatedByEmail') === editor.email
	const canSkip = isRecent && isSameEditor
	if (canSkip) return

	doc.transact(() => {
		metaMap.set('updatedAt', Date.now())
		metaMap.set('updatedByName', editor.name)
		metaMap.set('updatedByEmail', editor.email)
	}, localOrigin)
}

// Block ends become spaces so words from separate lines
// don't run together.
const blockEndPattern = /<\/(p|h[1-6]|li|blockquote|div)>/gi

export const convertHtmlToText = (html: string): string => {
	const spacedHtml = html.replace(blockEndPattern, ' $&')
	const template = document.createElement('template')
	template.innerHTML = spacedHtml
	const text = template.content.textContent ?? ''
	return text.replace(/\s+/g, ' ').trim()
}

const readTags = (doc: Y.Doc): string[] => {
	const tags = getMetaMap(doc).get('tags')
	const isList = Array.isArray(tags)
	if (!isList) return []
	return tags.filter((tag): tag is string => typeof tag === 'string')
}

export const readNoteSummary = (doc: Y.Doc): NoteSummaryT => {
	const title = getTitleText(doc).toString()
	const bodyText = convertHtmlToText(getBodyText(doc).toString())
	const preview = bodyText.slice(0, maxPreviewLength)
	const tags = readTags(doc)
	const metaMap = getMetaMap(doc)
	const updatedAt = Number(metaMap.get('updatedAt') ?? 0)
	const updatedByName = String(metaMap.get('updatedByName') ?? '')
	const updatedByEmail = String(metaMap.get('updatedByEmail') ?? '')
	return { title, preview, tags, updatedAt, updatedByName, updatedByEmail }
}

export const readNoteContent = (doc: Y.Doc): NoteContentT => {
	const title = getTitleText(doc).toString()
	const bodyHtml = getBodyText(doc).toString()
	const tags = readTags(doc)
	return { title, bodyHtml, tags }
}

// Drops the doc from memory and wipes its saved copy,
// with the files it showed.
export const forgetNoteDoc = async (noteId: string) => {
	const entry = getEntry(noteId)
	noteDocs.delete(noteId)
	await entry.whenLoaded
	await entry.persistence.clearData()
	entry.doc.destroy()
	await forgetNoteMedia(noteId).catch(() => undefined)
}
