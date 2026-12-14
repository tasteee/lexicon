export type NoteRoleT = 'owner' | 'editor'

export type NoteMemberT = {
	email: string
	name: string
}

// The list keeps these fields for every note. The note's
// content lives in its Y.Doc (see note-docs.ts).
export type NoteT = {
	id: string
	title: string
	preview: string
	updatedAt: number
	tags: string[]
	isPinned: boolean
	role: NoteRoleT
	ownerEmail: string
	isOnServer: boolean
	members: NoteMemberT[]
	updatedByName: string
	updatedByEmail: string
}

export const checkBoxHtml = '<span class="check-box" contenteditable="false"><z-icon name="check" size="sm"></z-icon></span>'

const dayMs = 24 * 60 * 60 * 1000

const monthDayFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })
const clockFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })

const getDayStart = (time: number): number => {
	const date = new Date(time)
	date.setHours(0, 0, 0, 0)
	return date.getTime()
}

// "Today", "Yesterday" or a short date like "Oct 6".
export const formatNoteDate = (updatedAt: number): string => {
	const daysAgo = Math.round((getDayStart(Date.now()) - getDayStart(updatedAt)) / dayMs)
	const isToday = daysAgo === 0
	if (isToday) return 'Today'
	const isYesterday = daysAgo === 1
	if (isYesterday) return 'Yesterday'
	return monthDayFormat.format(updatedAt)
}

// "Today 3:40 PM", "Yesterday 9:02 AM" or "Oct 6, 3:40 PM".
export const formatNoteTime = (updatedAt: number): string => {
	const dayText = formatNoteDate(updatedAt)
	const clockText = clockFormat.format(updatedAt)
	const isNamedDay = dayText === 'Today' || dayText === 'Yesterday'
	if (isNamedDay) return `${dayText} ${clockText}`
	return `${dayText}, ${clockText}`
}

// A first name, or the start of the email when a person
// was added before they ever signed in.
export const getShortName = (member: NoteMemberT): string => {
	const firstName = member.name.trim().split(' ')[0] ?? ''
	const isRealName = firstName !== '' && !firstName.includes('@')
	if (isRealName) return firstName
	return member.email.split('@')[0] ?? member.email
}

// Everyone on the note except the person reading it.
export const getOtherMemberNames = (note: NoteT, myEmail: string): string[] => {
	const otherMembers = note.members.filter((member) => member.email !== myEmail)
	return otherMembers.map(getShortName)
}

// "Ana", "Ana and Ben", or "Ana, Ben and 2 more".
export const joinNames = (names: string[]): string => {
	const firstName = names[0] ?? ''
	const isSingle = names.length === 1
	if (isSingle) return firstName
	const isPair = names.length === 2
	if (isPair) return `${firstName} and ${names[1]}`
	const extraCount = names.length - 2
	return `${firstName}, ${names[1]} and ${extraCount} more`
}

// "you", a first name, or empty when no one is recorded.
export const getEditorName = (note: NoteT, myEmail: string): string => {
	const hasEditor = note.updatedByEmail !== ''
	if (!hasEditor) return ''
	const isMe = note.updatedByEmail === myEmail
	if (isMe) return 'you'
	return getShortName({ email: note.updatedByEmail, name: note.updatedByName })
}
