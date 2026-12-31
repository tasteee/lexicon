import * as Y from 'yjs'
import { announceMediaRetry, uploadPendingMedia } from '../media/media-sync'
import { forgetNoteDoc, loadNoteDoc } from '../notes/note-docs'
import type { NoteMemberT, NoteRoleT, NoteT } from '../notes/notes-data'
import {
	addServerNote,
	getNoteById,
	notesState,
	openNote,
	refreshNoteFromDoc,
	removeNoteRecord
} from '../notes/notes-state.svelte'
import { accountState, clearAccount, getIsSignedIn, setSyncStatus, takePendingJoin } from './account-state.svelte'
import { callApi, readApiError, setUnauthorizedHandler } from './api-client'
import { decodeBase64, encodeBase64 } from './base64'
import { isSyncConfigured } from './sync-config'

const parallelSyncCount = 3
const minimumSyncGapMs = 20 * 1000

type ServerNoteT = {
	id: string
	role: NoteRoleT
	ownerEmail: string
	isPinned: boolean
	members?: NoteMemberT[]
}

type NoteListBodyT = { notes: ServerNoteT[] }
type NoteBodyT = { note: ServerNoteT }
type SyncBodyT = { update: string }

const runState = { isRunning: false, lastStartedAt: 0, shouldRunAgain: false }

// ---------- one note ----------

// Puts a note made on this device onto the server, so it
// can sync and be shared.
export const registerNote = async (note: NoteT): Promise<boolean> => {
	const result = await callApi<NoteBodyT>('POST', `/notes/${note.id}`)
	if (!result.isOk) return false
	note.isOnServer = true
	note.role = 'owner'
	note.ownerEmail = result.body.note.ownerEmail
	return true
}

// Sends this device's changes and takes the server's in
// one round trip.
export const syncNoteOverHttp = async (noteId: string): Promise<boolean> => {
	const doc = await loadNoteDoc(noteId)
	const stateVector = encodeBase64(Y.encodeStateVector(doc))
	const update = encodeBase64(Y.encodeStateAsUpdate(doc))
	const result = await callApi<SyncBodyT>('POST', `/notes/${noteId}/sync`, { stateVector, update })
	if (!result.isOk) return false
	Y.applyUpdate(doc, decodeBase64(result.body.update), 'server')
	refreshNoteFromDoc(noteId, doc)
	return true
}

const registerAndSync = async (note: NoteT) => {
	const isRegistered = await registerNote(note)
	if (!isRegistered) return
	await syncNoteOverHttp(note.id)
	await uploadPendingMedia(note.id).catch(() => false)
}

// Files go up after the text, so the note shows on other
// devices first and its files fill in as they arrive.
const uploadAllPendingMedia = async (noteIds: string[]): Promise<boolean> => {
	const outcomes: boolean[] = []

	for (const noteId of noteIds) {
		const isUploaded = await uploadPendingMedia(noteId).catch(() => false)
		outcomes.push(isUploaded)
	}

	return outcomes.every((outcome) => outcome)
}

const pendingRegistrations = new Map<string, Promise<void>>()

export const registerNoteInBackground = (note: NoteT) => {
	const canRegister = getIsSignedIn() && !note.isOnServer
	if (!canRegister) return
	const registration = registerAndSync(note)
	pendingRegistrations.set(note.id, registration)
	void registration.finally(() => pendingRegistrations.delete(note.id))
}

// Lets a delete wait for an upload that's still running,
// so the note can't come back on the next sync.
export const waitForRegistration = async (noteId: string) => {
	const registration = pendingRegistrations.get(noteId)
	if (registration) await registration
}

// ---------- the whole list ----------

const checkIsLocalOnly = (note: NoteT): boolean => !note.isOnServer

const mergeServerList = async (serverNotes: ServerNoteT[]) => {
	const serverIds = new Set(serverNotes.map((serverNote) => serverNote.id))

	// Gone from the server means the owner deleted it or
	// took this person's access away.
	const removedNotes = notesState.notes.filter((note) => note.isOnServer && !serverIds.has(note.id))

	for (const removedNote of removedNotes) {
		removeNoteRecord(removedNote.id)
		await forgetNoteDoc(removedNote.id)
	}

	for (const serverNote of serverNotes) {
		const localNote = getNoteById(serverNote.id)
		if (!localNote) addServerNote(serverNote)
		if (!localNote) continue
		localNote.isOnServer = true
		localNote.role = serverNote.role
		localNote.ownerEmail = serverNote.ownerEmail
		localNote.isPinned = serverNote.isPinned
		localNote.members = serverNote.members ?? []
	}
}

const syncInBatches = async (noteIds: string[]): Promise<boolean> => {
	const batchCount = Math.ceil(noteIds.length / parallelSyncCount)
	const batchStarts = Array.from({ length: batchCount }, (_, batchNumber) => batchNumber * parallelSyncCount)
	const outcomes: boolean[] = []

	for (const batchStart of batchStarts) {
		const batchIds = noteIds.slice(batchStart, batchStart + parallelSyncCount)
		const batchOutcomes = await Promise.all(batchIds.map(syncNoteOverHttp))
		outcomes.push(...batchOutcomes)
	}

	return outcomes.every((outcome) => outcome)
}

const runSyncPass = async (): Promise<boolean> => {
	const listResult = await callApi<NoteListBodyT>('GET', '/notes')
	if (!listResult.isOk) return false

	const localOnlyNotes = notesState.notes.filter(checkIsLocalOnly)
	const registrations = await Promise.all(localOnlyNotes.map(registerNote))
	const hasFailedRegistration = registrations.includes(false)
	await mergeServerList(listResult.body.notes)

	const serverNoteIds = notesState.notes.filter((note) => note.isOnServer).map((note) => note.id)
	const isAllSynced = await syncInBatches(serverNoteIds)
	const isMediaUploaded = await uploadAllPendingMedia(serverNoteIds)
	announceMediaRetry()
	return isAllSynced && isMediaUploaded && !hasFailedRegistration
}

// Pulls the note list and every note's changes. Calls that
// come in while a pass runs fold into one more pass.
export const runFullSync = async () => {
	if (!getIsSignedIn()) return

	if (runState.isRunning) {
		runState.shouldRunAgain = true
		return
	}

	runState.isRunning = true
	runState.lastStartedAt = Date.now()
	setSyncStatus('syncing')
	const isSynced = await runSyncPass()
	setSyncStatus(isSynced ? 'synced' : 'offline')
	runState.isRunning = false

	const shouldRunAgain = runState.shouldRunAgain
	runState.shouldRunAgain = false
	if (shouldRunAgain) void runFullSync()
}

const runSyncIfStale = () => {
	const isRecent = Date.now() - runState.lastStartedAt < minimumSyncGapMs
	if (isRecent) return
	void runFullSync()
}

// ---------- sharing ----------

type JoinOutcomeT = { isJoined: boolean; message: string }

export const joinSharedNote = async (noteId: string, linkToken: string): Promise<JoinOutcomeT> => {
	const result = await callApi<NoteBodyT>('POST', `/notes/${noteId}/join`, { linkToken })
	if (!result.isOk) return { isJoined: false, message: readApiError(result) }

	const hasNote = getNoteById(noteId) !== undefined
	if (!hasNote) addServerNote(result.body.note)
	await syncNoteOverHttp(noteId)
	openNote(noteId)
	return { isJoined: true, message: 'Shared note added' }
}

type ToastT = (message: string) => void

const completePendingJoin = async (showToast: ToastT) => {
	const pendingJoin = takePendingJoin()
	if (!pendingJoin) return
	const outcome = await joinSharedNote(pendingJoin.noteId, pendingJoin.linkToken)
	showToast(outcome.message)
}

// ---------- signing out ----------

// Every note leaves this device, so the next person to
// sign in here sees only their own. A last sync first
// sends any changes that haven't gone up yet.
export const signOut = async () => {
	await runFullSync()
	const noteIds = notesState.notes.map((note) => note.id)

	for (const noteId of noteIds) {
		removeNoteRecord(noteId)
		await forgetNoteDoc(noteId)
	}

	clearAccount()
}

// ---------- startup ----------

// Called once from App. Syncs now, when the app comes
// back into view, and when the connection returns.
export const startSyncing = (showToast: ToastT) => {
	if (!isSyncConfigured) return

	setUnauthorizedHandler(() => {
		const wasSignedIn = getIsSignedIn()
		if (!wasSignedIn) return
		clearAccount()
		showToast('Your sign-in ran out. Sign in again to sync.')
	})

	const handleVisibilityChange = () => {
		const isVisible = document.visibilityState === 'visible'
		if (isVisible) runSyncIfStale()
	}

	document.addEventListener('visibilitychange', handleVisibilityChange)
	window.addEventListener('online', () => void runFullSync())

	const isSignedIn = getIsSignedIn()
	const hasToken = accountState.token !== ''
	const canSync = isSignedIn && hasToken
	if (canSync) void syncThenJoin(showToast)
}

const syncThenJoin = async (showToast: ToastT) => {
	await runFullSync()
	await completePendingJoin(showToast)
}
