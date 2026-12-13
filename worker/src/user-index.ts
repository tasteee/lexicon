import { DurableObject } from 'cloudflare:workers'
import type { EnvT, NoteEntryT, NoteRoleT, UserT } from './env'

type NoteRowT = {
	id: string
	role: string
	owner_email: string
	is_pinned: number
	added_at: number
}

type ProfileRowT = {
	email: string
	name: string
	picture: string
}

const mapNoteRow = (row: NoteRowT): NoteEntryT => {
	return {
		id: row.id,
		role: row.role as NoteRoleT,
		ownerEmail: row.owner_email,
		isPinned: row.is_pinned === 1,
		addedAt: row.added_at
	}
}

// One per person, named by their email. It holds their
// profile and the notes they own or were added to. A person
// can be added to a note before they ever sign in.
// Cloudflare requires Durable Objects to be classes.
export class UserIndex extends DurableObject<EnvT> {
	constructor(ctx: DurableObjectState, env: EnvT) {
		super(ctx, env)
		const sql = ctx.storage.sql
		sql.exec('CREATE TABLE IF NOT EXISTS profile (email TEXT PRIMARY KEY, name TEXT, picture TEXT)')
		sql.exec('CREATE TABLE IF NOT EXISTS notes (id TEXT PRIMARY KEY, role TEXT, owner_email TEXT, is_pinned INTEGER, added_at INTEGER)')
	}

	saveProfile(user: UserT): void {
		this.ctx.storage.sql.exec('DELETE FROM profile')
		this.ctx.storage.sql.exec('INSERT INTO profile (email, name, picture) VALUES (?, ?, ?)', user.email, user.name, user.picture)
	}

	getProfile(): UserT | null {
		const rows = this.ctx.storage.sql.exec<ProfileRowT>('SELECT email, name, picture FROM profile').toArray()
		const row = rows[0]
		if (!row) return null
		return { email: row.email, name: row.name, picture: row.picture }
	}

	listNotes(): NoteEntryT[] {
		const rows = this.ctx.storage.sql.exec<NoteRowT>('SELECT * FROM notes ORDER BY added_at DESC').toArray()
		return rows.map(mapNoteRow)
	}

	addNote(entry: NoteEntryT): void {
		const isPinned = entry.isPinned ? 1 : 0
		const query = 'INSERT OR IGNORE INTO notes (id, role, owner_email, is_pinned, added_at) VALUES (?, ?, ?, ?, ?)'
		this.ctx.storage.sql.exec(query, entry.id, entry.role, entry.ownerEmail, isPinned, entry.addedAt)
	}

	removeNote(noteId: string): void {
		this.ctx.storage.sql.exec('DELETE FROM notes WHERE id = ?', noteId)
	}

	setPinned(noteId: string, isPinned: boolean): void {
		const pinnedValue = isPinned ? 1 : 0
		this.ctx.storage.sql.exec('UPDATE notes SET is_pinned = ? WHERE id = ?', pinnedValue, noteId)
	}
}
