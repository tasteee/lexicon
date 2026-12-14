export type NoteRoleT = 'owner' | 'editor'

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
}

export const checkBoxHtml = '<span class="check-box" contenteditable="false"><z-icon name="check" size="sm"></z-icon></span>'

const dayMs = 24 * 60 * 60 * 1000

const monthDayFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })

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
