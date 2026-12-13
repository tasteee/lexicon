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

export type SeedNoteT = {
	title: string
	bodyHtml: string
	tags: string[]
	isPinned: boolean
}

export const checkBoxHtml = '<span class="check-box" contenteditable="false"><z-icon name="check" size="sm"></z-icon></span>'

const showcaseBodyHtml = `
	<p>Everything this editor can do, in one note. Select any text to style it.</p>
	<h2>Title</h2>
	<h3>Heading</h3>
	<h4>Subheading</h4>
	<p>Body text can be <span class="mark isBold">bold</span>, <span class="mark isMedium">medium</span>, <i>italic</i>, <u>underlined</u>, <s>struck</s>, <span class="mark isPink">colored</span>, or a <a href="https://example.com">link</a>.</p>
	<p class="isSmall">Small text is for side notes and credits.</p>
	<blockquote>Write the hook first. Everything else is just getting there.</blockquote>
	<ul><li>Tune the acoustic down a half step</li><li>Bring the good cable</li></ul>
	<ol><li>Record the scratch vocal</li><li>Comp the best takes</li></ol>
	<ul class="isChecklist"><li class="isChecked">${checkBoxHtml}Book the room</li><li>${checkBoxHtml}Print lyric sheets</li></ul>
	<div class="callout isNeutral">Session starts at noon. Doors open fifteen minutes early.</div>
	<div class="callout isRed">The hard drive is almost full. Clear space before recording.</div>
	<div class="callout isYellow">The bridge is still a placeholder.</div>
	<div class="callout isGreen">Verse two is done and approved.</div>
`

const dayMs = 24 * 60 * 60 * 1000

type SimpleSeedInputT = {
	title: string
	text: string
	tags: string[]
}

const buildSimpleSeed = (input: SimpleSeedInputT): SeedNoteT => {
	const bodyHtml = `<p>${input.text}</p>`
	return { title: input.title, bodyHtml, tags: input.tags, isPinned: false }
}

// The notes a first-time visitor starts with.
export const createSeedNotes = (): SeedNoteT[] => {
	const showcaseNote: SeedNoteT = {
		title: 'Studio day plan',
		bodyHtml: showcaseBodyHtml,
		tags: ['Music'],
		isPinned: true
	}

	const chorusNote = buildSimpleSeed({ title: 'Chorus ideas', text: 'Try the melody a third higher on the last line.', tags: ['Music', 'Ideas'] })
	chorusNote.isPinned = true
	const groceriesNote = buildSimpleSeed({ title: 'Groceries', text: 'Oat milk, limes, rice, coffee filters.', tags: ['Home'] })
	const appIdeasNote = buildSimpleSeed({ title: 'App ideas', text: 'A chord builder that starts from a bass line.', tags: ['Ideas'] })
	const booksNote = buildSimpleSeed({ title: 'Books to read', text: 'Ask around for one good novel and one about sound.', tags: ['Home'] })
	return [showcaseNote, chorusNote, groceriesNote, appIdeasNote, booksNote]
}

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
