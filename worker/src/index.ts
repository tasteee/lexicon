import { createRandomToken } from './base64'
import type { EnvT, MemberSummaryT, NoteEntryT, NoteListEntryT, UserT } from './env'
import { finishGoogleSignIn, readSession, startGoogleSignIn } from './google-auth'
import type { SessionPayloadT } from './google-auth'
import { readJsonBody, respondToPreflight, respondWithError, respondWithJson, withCors } from './http'
import { mediaChunkBytes } from './note-room'

export { NoteRoom } from './note-room'
export { UserIndex } from './user-index'

const noteIdPattern = /^[A-Za-z0-9_-]{8,64}$/
const mediaIdPattern = /^[A-Za-z0-9_-]{8,64}$/
const chunkIndexPattern = /^\d{1,3}$/
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type RouteContextT = {
	env: EnvT
	request: Request
	session: SessionPayloadT
	noteId: string
	pathParts: string[]
}

type SyncBodyT = { stateVector?: string; update?: string }
type PinBodyT = { isPinned?: boolean }
type InviteBodyT = { email?: string }
type JoinBodyT = { linkToken?: string }
type MediaBodyT = { kind?: unknown; type?: unknown; name?: unknown; size?: unknown }

const getNoteRoom = (env: EnvT, noteId: string) => {
	return env.NOTE_ROOM.get(env.NOTE_ROOM.idFromName(noteId))
}

const getUserIndex = (env: EnvT, email: string) => {
	return env.USER_INDEX.get(env.USER_INDEX.idFromName(email))
}

const buildUser = (session: SessionPayloadT): UserT => {
	return { email: session.email, name: session.name, picture: session.picture }
}

const respondNotFound = (): Response => {
	return respondWithError(404, 'Not found.')
}

const respondNoAccess = (): Response => {
	return respondWithError(403, 'You do not have access to this note.')
}

// ---------- note routes ----------

const createNote = async (context: RouteContextT): Promise<Response> => {
	const room = getNoteRoom(context.env, context.noteId)
	const user = buildUser(context.session)
	const result = await room.create(user)
	const isTaken = result === 'taken'
	if (isTaken) return respondWithError(409, 'That note id belongs to someone else.')

	const entry: NoteEntryT = { id: context.noteId, role: 'owner', ownerEmail: user.email, isPinned: false, addedAt: Date.now() }
	await getUserIndex(context.env, user.email).addNote(entry)
	return respondWithJson({ note: entry })
}

const setPinned = async (context: RouteContextT): Promise<Response> => {
	const body = await readJsonBody<PinBodyT>(context.request)
	const isPinned = body?.isPinned === true
	await getUserIndex(context.env, context.session.email).setPinned(context.noteId, isPinned)
	return respondWithJson({ isPinned })
}

// The owner deletes the note for everyone. Anyone else
// just leaves it.
const deleteOrLeaveNote = async (context: RouteContextT): Promise<Response> => {
	const room = getNoteRoom(context.env, context.noteId)
	const email = context.session.email
	const role = await room.getRole(email)
	const isOwner = role === 'owner'

	if (!isOwner) {
		await room.removeMember(email)
		await getUserIndex(context.env, email).removeNote(context.noteId)
		return respondWithJson({ left: true })
	}

	const memberEmails = await room.deleteNote()

	for (const memberEmail of memberEmails) {
		await getUserIndex(context.env, memberEmail).removeNote(context.noteId)
	}

	return respondWithJson({ deleted: true })
}

const syncNote = async (context: RouteContextT): Promise<Response> => {
	const room = getNoteRoom(context.env, context.noteId)
	const role = await room.getRole(context.session.email)
	if (!role) return respondNoAccess()

	const body = await readJsonBody<SyncBodyT>(context.request)
	const hasBody = typeof body?.stateVector === 'string' && typeof body.update === 'string'
	if (!hasBody) return respondWithError(400, 'Send a stateVector and an update.')

	const result = await room.syncOverHttp(body.stateVector as string, body.update as string)
	return respondWithJson(result)
}

const listMembers = async (context: RouteContextT): Promise<Response> => {
	const room = getNoteRoom(context.env, context.noteId)
	const role = await room.getRole(context.session.email)
	if (!role) return respondNoAccess()

	await room.refreshMember(buildUser(context.session))
	const view = await room.listMembers()
	const isOwner = role === 'owner'
	const linkToken = isOwner ? view.linkToken : ''
	return respondWithJson({ ownerEmail: view.ownerEmail, members: view.members, linkToken, role })
}

const inviteMember = async (context: RouteContextT): Promise<Response> => {
	const room = getNoteRoom(context.env, context.noteId)
	const role = await room.getRole(context.session.email)
	const isOwner = role === 'owner'
	if (!isOwner) return respondWithError(403, 'Only the owner can share this note.')

	const body = await readJsonBody<InviteBodyT>(context.request)
	const email = (body?.email ?? '').trim().toLowerCase()
	const isEmail = emailPattern.test(email)
	if (!isEmail) return respondWithError(400, 'That email address looks wrong.')

	const knownProfile = await getUserIndex(context.env, email).getProfile()
	const invitee: UserT = knownProfile ?? { email, name: email, picture: '' }
	await room.addMember(invitee)

	const entry: NoteEntryT = { id: context.noteId, role: 'editor', ownerEmail: context.session.email, isPinned: false, addedAt: Date.now() }
	await getUserIndex(context.env, email).addNote(entry)
	return respondWithJson({ member: { ...invitee, role: 'editor' } })
}

const removeMember = async (context: RouteContextT): Promise<Response> => {
	const room = getNoteRoom(context.env, context.noteId)
	const role = await room.getRole(context.session.email)
	const isOwner = role === 'owner'
	if (!isOwner) return respondWithError(403, 'Only the owner can remove people.')

	const memberEmail = decodeURIComponent(context.pathParts[3] ?? '').toLowerCase()
	const isSelf = memberEmail === context.session.email
	if (isSelf) return respondWithError(400, 'The owner cannot be removed.')

	await room.removeMember(memberEmail)
	await getUserIndex(context.env, memberEmail).removeNote(context.noteId)
	return respondWithJson({ removed: memberEmail })
}

const setShareLink = async (context: RouteContextT, isOn: boolean): Promise<Response> => {
	const room = getNoteRoom(context.env, context.noteId)
	const role = await room.getRole(context.session.email)
	const isOwner = role === 'owner'
	if (!isOwner) return respondWithError(403, 'Only the owner can change the link.')

	const linkToken = isOn ? createRandomToken(18) : ''
	await room.setLinkToken(linkToken)
	return respondWithJson({ linkToken })
}

const joinWithLink = async (context: RouteContextT): Promise<Response> => {
	const room = getNoteRoom(context.env, context.noteId)
	const body = await readJsonBody<JoinBodyT>(context.request)
	const linkToken = body?.linkToken ?? ''
	const isLinkValid = await room.checkLinkToken(linkToken)
	if (!isLinkValid) return respondWithError(403, 'That share link was turned off.')

	const user = buildUser(context.session)
	await room.addMember(user)
	const view = await room.listMembers()
	const role = await room.getRole(user.email)
	const isOwner = role === 'owner'
	const entryRole = isOwner ? 'owner' : 'editor'
	const entry: NoteEntryT = { id: context.noteId, role: entryRole, ownerEmail: view.ownerEmail, isPinned: false, addedAt: Date.now() }
	await getUserIndex(context.env, user.email).addNote(entry)
	return respondWithJson({ note: entry })
}

// ---------- files ----------

// POST media/<id> starts a file, POST media/<id>/<n> sends
// piece n, GET media/<id> tells what arrived, and GET
// media/<id>/<n> returns piece n. Anyone on the note can
// add and read its files.
const routeMediaRequest = async (context: RouteContextT): Promise<Response> => {
	const room = getNoteRoom(context.env, context.noteId)
	const role = await room.getRole(context.session.email)
	if (!role) return respondNoAccess()

	const mediaId = context.pathParts[3] ?? ''
	const isMediaIdValid = mediaIdPattern.test(mediaId)
	if (!isMediaIdValid) return respondNotFound()
	const chunkPart = context.pathParts[4]
	const hasChunk = chunkPart !== undefined
	const isChunkValid = hasChunk && chunkIndexPattern.test(chunkPart)
	if (hasChunk && !isChunkValid) return respondNotFound()
	const isTooLong = context.pathParts.length > 5
	if (isTooLong) return respondNotFound()
	const chunkIndex = Number(chunkPart ?? -1)
	const method = context.request.method

	if (method === 'POST' && !hasChunk) return startMedia(context, mediaId)
	if (method === 'POST' && hasChunk) return saveMediaChunk(context, mediaId, chunkIndex)
	if (method === 'GET' && !hasChunk) return readMediaInfo(context, mediaId)
	if (method === 'GET' && hasChunk) return readMediaChunk(context, mediaId, chunkIndex)
	return respondNotFound()
}

const startMedia = async (context: RouteContextT, mediaId: string): Promise<Response> => {
	const body = await readJsonBody<MediaBodyT>(context.request)
	const kind = typeof body?.kind === 'string' ? body.kind : ''
	const type = typeof body?.type === 'string' ? body.type : ''
	const name = typeof body?.name === 'string' ? body.name : ''
	const size = typeof body?.size === 'number' ? body.size : 0
	const result = await getNoteRoom(context.env, context.noteId).startMedia(mediaId, { kind, type, name, size })
	if ('error' in result) return respondWithError(400, result.error)
	return respondWithJson(result)
}

const saveMediaChunk = async (context: RouteContextT, mediaId: string, chunkIndex: number): Promise<Response> => {
	const lengthHeader = Number(context.request.headers.get('Content-Length') ?? 0)
	const isTooBig = lengthHeader > mediaChunkBytes
	if (isTooBig) return respondWithError(413, 'That piece is too big.')
	const data = await context.request.arrayBuffer()
	const isPieceTooBig = data.byteLength > mediaChunkBytes
	if (isPieceTooBig) return respondWithError(413, 'That piece is too big.')
	const problem = await getNoteRoom(context.env, context.noteId).saveMediaChunk(mediaId, chunkIndex, data)
	const hasProblem = problem !== ''
	if (hasProblem) return respondWithError(400, problem)
	return respondWithJson({ saved: chunkIndex })
}

const readMediaInfo = async (context: RouteContextT, mediaId: string): Promise<Response> => {
	const media = await getNoteRoom(context.env, context.noteId).readMediaInfo(mediaId)
	if (!media) return respondNotFound()
	return respondWithJson({ media })
}

// Files never change once sent, so a device may keep a
// piece as long as it likes.
const readMediaChunk = async (context: RouteContextT, mediaId: string, chunkIndex: number): Promise<Response> => {
	const data = await getNoteRoom(context.env, context.noteId).readMediaChunk(mediaId, chunkIndex)
	if (!data) return respondNotFound()
	const headers = { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'private, max-age=31536000, immutable' }
	return new Response(data, { headers })
}

const routeNoteRequest = async (context: RouteContextT): Promise<Response> => {
	const method = context.request.method
	const action = context.pathParts[2] ?? ''
	const routeKey = `${method} ${action}`
	if (routeKey === 'POST ') return createNote(context)
	if (routeKey === 'PATCH ') return setPinned(context)
	if (routeKey === 'DELETE ') return deleteOrLeaveNote(context)
	if (routeKey === 'POST sync') return syncNote(context)
	if (routeKey === 'GET members') return listMembers(context)
	if (routeKey === 'POST members') return inviteMember(context)
	if (routeKey === 'DELETE members') return removeMember(context)
	if (routeKey === 'POST link') return setShareLink(context, true)
	if (routeKey === 'DELETE link') return setShareLink(context, false)
	if (routeKey === 'POST join') return joinWithLink(context)
	if (action === 'media') return routeMediaRequest(context)
	return respondNotFound()
}

// ---------- signed-in routes ----------

// Each note comes with the names of the people on it, so
// the list can show who a note is shared with.
const addMembersToEntry = async (env: EnvT, entry: NoteEntryT): Promise<NoteListEntryT> => {
	const view = await getNoteRoom(env, entry.id).listMembers()
	const members: MemberSummaryT[] = view.members.map((member) => ({ email: member.email, name: member.name }))
	return { ...entry, members }
}

const listNotes = async (env: EnvT, session: SessionPayloadT): Promise<Response> => {
	const entries = await getUserIndex(env, session.email).listNotes()
	const notes = await Promise.all(entries.map((entry) => addMembersToEntry(env, entry)))
	return respondWithJson({ notes })
}

const openLiveSocket = async (env: EnvT, request: Request, session: SessionPayloadT, noteId: string): Promise<Response> => {
	const isUpgrade = request.headers.get('Upgrade') === 'websocket'
	if (!isUpgrade) return respondWithError(426, 'Expected a WebSocket.')

	const room = getNoteRoom(env, noteId)
	const headers = new Headers(request.headers)
	headers.set('X-User-Email', session.email)
	const roomRequest = new Request(request.url, { headers })
	return room.fetch(roomRequest)
}

const routeSignedInRequest = async (env: EnvT, request: Request, pathParts: string[]): Promise<Response> => {
	const session = await readSession(env, request)
	if (!session) return respondWithError(401, 'Sign in first.')

	const section = pathParts[0] ?? ''
	const noteId = pathParts[1] ?? ''
	const hasNoteId = noteId !== ''
	const isValidNoteId = noteIdPattern.test(noteId)
	const isMe = section === 'me' && request.method === 'GET'
	const isNoteList = section === 'notes' && !hasNoteId && request.method === 'GET'
	const isLive = section === 'live' && isValidNoteId
	const isNote = section === 'notes' && isValidNoteId

	if (isMe) return respondWithJson({ user: buildUser(session) })
	if (isNoteList) return listNotes(env, session)
	if (isLive) return openLiveSocket(env, request, session, noteId)
	if (!isNote) return respondNotFound()
	return routeNoteRequest({ env, request, session, noteId, pathParts })
}

const saveProfile = async (env: EnvT, user: UserT): Promise<void> => {
	await getUserIndex(env, user.email).saveProfile(user)
}

const routeRequest = async (env: EnvT, request: Request): Promise<Response> => {
	const url = new URL(request.url)
	const pathParts = url.pathname.split('/').filter((part) => part !== '')
	const path = `/${pathParts.join('/')}`
	const isSignInStart = path === '/auth/google'
	const isSignInCallback = path === '/auth/google/callback'
	const isHealthCheck = path === '/'
	if (isSignInStart) return startGoogleSignIn(env, request)
	if (isSignInCallback) return finishGoogleSignIn(env, request, (user) => saveProfile(env, user))
	if (isHealthCheck) return respondWithJson({ name: 'lexicon-api', isUp: true })
	return routeSignedInRequest(env, request, pathParts)
}

export default {
	fetch: async (request: Request, env: EnvT): Promise<Response> => {
		const isPreflight = request.method === 'OPTIONS'
		if (isPreflight) return respondToPreflight(env, request)
		const response = await routeRequest(env, request)
		return withCors(env, request, response)
	}
} satisfies ExportedHandler<EnvT>
