import type { NoteRoom } from './note-room'
import type { UserIndex } from './user-index'

export type EnvT = {
	ALLOWED_ORIGINS: string
	GOOGLE_CLIENT_ID: string
	GOOGLE_CLIENT_SECRET: string
	SESSION_SECRET: string
	NOTE_ROOM: DurableObjectNamespace<NoteRoom>
	USER_INDEX: DurableObjectNamespace<UserIndex>
}

export type NoteRoleT = 'owner' | 'editor'

export type UserT = {
	email: string
	name: string
	picture: string
}

export type NoteEntryT = {
	id: string
	role: NoteRoleT
	ownerEmail: string
	isPinned: boolean
	addedAt: number
}

export type MemberSummaryT = {
	email: string
	name: string
}

export type NoteListEntryT = NoteEntryT & {
	members: MemberSummaryT[]
}

export type MemberT = {
	email: string
	name: string
	picture: string
	role: NoteRoleT
}
