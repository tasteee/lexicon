import { WebsocketProvider } from 'y-websocket'
import type * as Y from 'yjs'
import { accountState } from './account-state.svelte'
import { liveUrl } from './sync-config'

// Close codes the note room sends.
const accessRemovedCode = 4003
const noteDeletedCode = 4004

export type PeerToneT = 'primary' | 'secondary' | 'tertiary' | 'success' | 'warning'

export type PeerT = {
	email: string
	name: string
	picture: string
	tone: PeerToneT
}

export type LiveConnectionT = 'off' | 'connecting' | 'live'

type LiveStateT = {
	peers: PeerT[]
	connection: LiveConnectionT
}

type AwarenessUserT = {
	email?: string
	name?: string
	picture?: string
}

type AwarenessStateT = {
	user?: AwarenessUserT
}

type CloseEventLikeT = {
	code?: number
}

export const liveState = $state<LiveStateT>({ peers: [], connection: 'off' })

const peerTones: PeerToneT[] = ['primary', 'secondary', 'tertiary', 'success', 'warning']

// The same person gets the same color on every device.
const pickTone = (email: string): PeerToneT => {
	const characterCodes = [...email].map((character) => character.charCodeAt(0))
	const codeTotal = characterCodes.reduce((total, code) => total + code, 0)
	return peerTones[codeTotal % peerTones.length] as PeerToneT
}

const buildPeer = (user: AwarenessUserT): PeerT => {
	const email = user.email ?? ''
	const name = user.name ?? email
	return { email, name, picture: user.picture ?? '', tone: pickTone(email) }
}

// Everyone else in the note, one entry per person even
// when they have it open on two devices.
const readPeers = (provider: WebsocketProvider): PeerT[] => {
	const ownEmail = accountState.user?.email ?? ''
	const states = [...provider.awareness.getStates().values()] as AwarenessStateT[]
	const users = states.map((state) => state.user).filter((user): user is AwarenessUserT => Boolean(user?.email))
	const otherUsers = users.filter((user) => user.email !== ownEmail)
	const peersByEmail = new Map(otherUsers.map((user) => [user.email, buildPeer(user)]))
	return [...peersByEmail.values()]
}

type LiveNoteOptionsT = {
	noteId: string
	doc: Y.Doc
	onLostAccess: () => void
}

// Opens the note's live room. Returns a function that
// closes it.
export const connectLiveNote = (options: LiveNoteOptionsT): (() => void) => {
	const params = { token: accountState.token }
	const provider = new WebsocketProvider(liveUrl, options.noteId, options.doc, { params })
	const user = accountState.user
	if (user) provider.awareness.setLocalStateField('user', { email: user.email, name: user.name, picture: user.picture })
	liveState.connection = 'connecting'

	const handleAwarenessChange = () => {
		liveState.peers = readPeers(provider)
	}

	const handleStatus = (event: { status: string }) => {
		const isConnected = event.status === 'connected'
		liveState.connection = isConnected ? 'live' : 'connecting'
	}

	const handleClose = (event: CloseEventLikeT | null) => {
		const closeCode = event?.code ?? 0
		const isAccessRemoved = closeCode === accessRemovedCode
		const isDeleted = closeCode === noteDeletedCode
		const hasLostAccess = isAccessRemoved || isDeleted
		if (!hasLostAccess) return
		provider.shouldConnect = false
		options.onLostAccess()
	}

	provider.awareness.on('change', handleAwarenessChange)
	provider.on('status', handleStatus)
	provider.on('connection-close', handleClose)

	const disconnect = () => {
		provider.awareness.off('change', handleAwarenessChange)
		provider.destroy()
		liveState.peers = []
		liveState.connection = 'off'
	}

	return disconnect
}
