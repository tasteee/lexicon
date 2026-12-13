import { DurableObject } from 'cloudflare:workers'
import * as decoding from 'lib0/decoding'
import * as encoding from 'lib0/encoding'
import * as syncProtocol from 'y-protocols/sync'
import * as Y from 'yjs'
import { decodeBase64, encodeBase64 } from './base64'
import type { EnvT, MemberT, NoteRoleT, UserT } from './env'
import {
	buildAwarenessRemoval,
	buildQueryAwarenessMessage,
	buildUpdateMessage,
	messageAwareness,
	messageQueryAwareness,
	messageSync,
	readAwarenessClocks
} from './yjs-messages'
import type { AwarenessClockT } from './yjs-messages'

// Past this many stored updates, they're merged into one.
const compactionThreshold = 200

type MemberRowT = {
	email: string
	name: string
	picture: string
	role: string
}

type UpdateRowT = {
	data: ArrayBuffer
}

type MetaRowT = {
	value: string
}

type SocketAttachmentT = {
	email: string
	awarenessClocks: AwarenessClockT[]
}

export type CreateResultT = 'created' | 'exists' | 'taken'

export type MembersViewT = {
	ownerEmail: string
	members: MemberT[]
	linkToken: string
}

export type HttpSyncResultT = {
	update: string
}

const mapMemberRow = (row: MemberRowT): MemberT => {
	return { email: row.email, name: row.name, picture: row.picture, role: row.role as NoteRoleT }
}

const toBytes = (data: ArrayBuffer | string | Uint8Array): Uint8Array => {
	const isText = typeof data === 'string'
	if (isText) return new TextEncoder().encode(data)
	const isBytes = data instanceof Uint8Array
	if (isBytes) return data
	return new Uint8Array(data)
}

// One per note, named by the note's id. It holds who may
// edit the note and its Yjs history, and relays live edits
// between open sockets. Sockets use the hibernation API so
// an idle note costs nothing.
// Cloudflare requires Durable Objects to be classes.
export class NoteRoom extends DurableObject<EnvT> {
	doc: Y.Doc | null = null
	storedUpdateCount = 0

	constructor(ctx: DurableObjectState, env: EnvT) {
		super(ctx, env)
		this.ensureTables()
	}

	ensureTables(): void {
		const sql = this.ctx.storage.sql
		sql.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)')
		sql.exec('CREATE TABLE IF NOT EXISTS members (email TEXT PRIMARY KEY, name TEXT, picture TEXT, role TEXT)')
		sql.exec('CREATE TABLE IF NOT EXISTS updates (id INTEGER PRIMARY KEY AUTOINCREMENT, data BLOB)')
	}

	// ---------- meta and members ----------

	readMeta(key: string): string {
		const rows = this.ctx.storage.sql.exec<MetaRowT>('SELECT value FROM meta WHERE key = ?', key).toArray()
		return rows[0]?.value ?? ''
	}

	writeMeta(key: string, value: string): void {
		this.ctx.storage.sql.exec('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', key, value)
	}

	create(owner: UserT): CreateResultT {
		const currentOwner = this.readMeta('ownerEmail')
		const hasOwner = currentOwner !== ''
		const isSameOwner = currentOwner === owner.email
		if (hasOwner && isSameOwner) return 'exists'
		if (hasOwner) return 'taken'

		this.writeMeta('ownerEmail', owner.email)
		this.saveMember(owner, 'owner')
		return 'created'
	}

	getRole(email: string): NoteRoleT | null {
		const rows = this.ctx.storage.sql.exec<MemberRowT>('SELECT * FROM members WHERE email = ?', email).toArray()
		const row = rows[0]
		if (!row) return null
		return row.role as NoteRoleT
	}

	saveMember(user: UserT, role: NoteRoleT): void {
		const query = 'INSERT OR REPLACE INTO members (email, name, picture, role) VALUES (?, ?, ?, ?)'
		this.ctx.storage.sql.exec(query, user.email, user.name, user.picture, role)
	}

	// Keeps a member's name and picture current each time
	// they open the note.
	refreshMember(user: UserT): void {
		const role = this.getRole(user.email)
		if (!role) return
		this.saveMember(user, role)
	}

	listMembers(): MembersViewT {
		const rows = this.ctx.storage.sql.exec<MemberRowT>('SELECT * FROM members').toArray()
		const members = rows.map(mapMemberRow)
		const ownerEmail = this.readMeta('ownerEmail')
		const linkToken = this.readMeta('linkToken')
		return { ownerEmail, members, linkToken }
	}

	// Returns false when that person already has access.
	addMember(user: UserT): boolean {
		const existingRole = this.getRole(user.email)
		const isAlreadyMember = existingRole !== null
		if (isAlreadyMember) return false
		this.saveMember(user, 'editor')
		return true
	}

	removeMember(email: string): void {
		this.ctx.storage.sql.exec("DELETE FROM members WHERE email = ? AND role != 'owner'", email)
		const memberSockets = this.ctx.getWebSockets(email)

		for (const socket of memberSockets) {
			socket.close(4003, 'Access removed')
		}
	}

	setLinkToken(linkToken: string): void {
		this.writeMeta('linkToken', linkToken)
	}

	checkLinkToken(linkToken: string): boolean {
		const savedToken = this.readMeta('linkToken')
		const hasLink = savedToken !== ''
		return hasLink && savedToken === linkToken
	}

	// Wipes the note and returns who had access, so their
	// note lists can drop it.
	async deleteNote(): Promise<string[]> {
		const memberEmails = this.listMembers().members.map((member) => member.email)

		for (const socket of this.ctx.getWebSockets()) {
			socket.close(4004, 'Note deleted')
		}

		this.doc = null
		this.storedUpdateCount = 0
		await this.ctx.storage.deleteAll()
		this.ensureTables()
		return memberEmails
	}

	// ---------- Yjs storage ----------

	loadDoc(): Y.Doc {
		const loadedDoc = this.doc
		if (loadedDoc) return loadedDoc

		const doc = new Y.Doc()
		const rows = this.ctx.storage.sql.exec<UpdateRowT>('SELECT data FROM updates ORDER BY id').toArray()

		Y.transact(doc, () => {
			for (const row of rows) {
				Y.applyUpdate(doc, new Uint8Array(row.data))
			}
		})

		this.storedUpdateCount = rows.length
		doc.on('update', (update: Uint8Array, origin: unknown) => this.handleDocUpdate(update, origin))
		this.doc = doc
		return doc
	}

	handleDocUpdate(update: Uint8Array, origin: unknown): void {
		this.storeUpdate(update)
		const message = buildUpdateMessage(update)

		for (const socket of this.ctx.getWebSockets()) {
			const isSender = socket === origin
			if (isSender) continue
			this.sendSafely(socket, message)
		}
	}

	storeUpdate(update: Uint8Array): void {
		this.ctx.storage.sql.exec('INSERT INTO updates (data) VALUES (?)', update)
		this.storedUpdateCount += 1
		const shouldCompact = this.storedUpdateCount > compactionThreshold
		if (shouldCompact) this.compact()
	}

	compact(): void {
		const doc = this.doc
		if (!doc) return
		const fullState = Y.encodeStateAsUpdate(doc)

		this.ctx.storage.transactionSync(() => {
			this.ctx.storage.sql.exec('DELETE FROM updates')
			this.ctx.storage.sql.exec('INSERT INTO updates (data) VALUES (?)', fullState)
		})

		this.storedUpdateCount = 1
	}

	// One round trip: takes the app's changes, returns what
	// the app is missing. Used to sync notes that aren't open.
	syncOverHttp(stateVectorText: string, updateText: string): HttpSyncResultT {
		const doc = this.loadDoc()
		const clientUpdate = decodeBase64(updateText)
		const clientStateVector = decodeBase64(stateVectorText)
		Y.applyUpdate(doc, clientUpdate, 'http')
		const missingUpdate = Y.encodeStateAsUpdate(doc, clientStateVector)
		return { update: encodeBase64(missingUpdate) }
	}

	// ---------- live sockets ----------

	async fetch(request: Request): Promise<Response> {
		const isUpgrade = request.headers.get('Upgrade') === 'websocket'
		if (!isUpgrade) return new Response('Expected a WebSocket', { status: 426 })

		const email = request.headers.get('X-User-Email') ?? ''
		const role = this.getRole(email)
		if (!role) return new Response('No access to this note', { status: 403 })

		const socketPair = new WebSocketPair()
		const clientSocket = socketPair[0]
		const serverSocket = socketPair[1]
		this.ctx.acceptWebSocket(serverSocket, [email])
		const attachment: SocketAttachmentT = { email, awarenessClocks: [] }
		serverSocket.serializeAttachment(attachment)

		// Ask everyone already here to resend their presence,
		// so the newcomer sees them right away.
		const queryMessage = buildQueryAwarenessMessage()

		for (const socket of this.ctx.getWebSockets()) {
			const isNewcomer = socket === serverSocket
			if (isNewcomer) continue
			this.sendSafely(socket, queryMessage)
		}

		return new Response(null, { status: 101, webSocket: clientSocket })
	}

	async webSocketMessage(socket: WebSocket, data: ArrayBuffer | string): Promise<void> {
		const attachment = socket.deserializeAttachment() as SocketAttachmentT
		const role = this.getRole(attachment.email)

		if (!role) {
			socket.close(4003, 'Access removed')
			return
		}

		const message = toBytes(data)
		const decoder = decoding.createDecoder(message)
		const messageType = decoding.readVarUint(decoder)
		const isSync = messageType === messageSync
		const isAwareness = messageType === messageAwareness
		const isQuery = messageType === messageQueryAwareness
		if (isSync) this.handleSyncMessage(socket, decoder)
		if (isAwareness) this.handleAwarenessMessage(socket, attachment, decoder, message)
		if (isQuery) this.sendSafely(socket, buildQueryAwarenessMessage())
	}

	handleSyncMessage(socket: WebSocket, decoder: decoding.Decoder): void {
		const doc = this.loadDoc()
		const encoder = encoding.createEncoder()
		encoding.writeVarUint(encoder, messageSync)
		syncProtocol.readSyncMessage(decoder, encoder, doc, socket)
		const hasReply = encoding.length(encoder) > 1
		if (hasReply) this.sendSafely(socket, encoding.toUint8Array(encoder))
	}

	// Presence is relayed to everyone, the sender included,
	// since the y-websocket client reconnects when it hears
	// nothing for 30 seconds.
	handleAwarenessMessage(socket: WebSocket, attachment: SocketAttachmentT, decoder: decoding.Decoder, message: Uint8Array): void {
		const update = decoding.readVarUint8Array(decoder)
		const clocks = readAwarenessClocks(update)
		const nextAttachment: SocketAttachmentT = { email: attachment.email, awarenessClocks: clocks }
		socket.serializeAttachment(nextAttachment)

		for (const peerSocket of this.ctx.getWebSockets()) {
			this.sendSafely(peerSocket, message)
		}
	}

	async webSocketClose(socket: WebSocket): Promise<void> {
		this.announceDeparture(socket)
	}

	async webSocketError(socket: WebSocket): Promise<void> {
		this.announceDeparture(socket)
	}

	announceDeparture(leavingSocket: WebSocket): void {
		const attachment = leavingSocket.deserializeAttachment() as SocketAttachmentT | null
		const hasClocks = attachment !== null && attachment.awarenessClocks.length > 0
		if (!hasClocks) return
		const removal = buildAwarenessRemoval(attachment.awarenessClocks)

		for (const socket of this.ctx.getWebSockets()) {
			const isLeaving = socket === leavingSocket
			if (isLeaving) continue
			this.sendSafely(socket, removal)
		}
	}

	sendSafely(socket: WebSocket, message: Uint8Array): void {
		try {
			socket.send(message)
		} catch {
			// The socket is already closing. Its close handler
			// cleans up.
		}
	}
}
