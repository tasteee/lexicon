export type NoteT = {
	id: string
	title: string
	preview: string
	date: string
	tags: string[]
	isPinned: boolean
	bodyHtml: string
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

type SimpleNoteInputT = {
	id: string
	title: string
	preview: string
	date: string
	tags: string[]
}

const buildSimpleNote = (input: SimpleNoteInputT): NoteT => {
	const bodyHtml = `<p>${input.preview}</p>`
	return { id: input.id, title: input.title, preview: input.preview, date: input.date, tags: input.tags, isPinned: false, bodyHtml }
}

export const createSeedNotes = (): NoteT[] => {
	const showcaseNote: NoteT = {
		id: 'n1',
		title: 'Studio day plan',
		preview: 'Everything this editor can do, in one note.',
		date: 'Today',
		tags: ['Music'],
		isPinned: true,
		bodyHtml: showcaseBodyHtml
	}

	const chorusNote = buildSimpleNote({
		id: 'n2',
		title: 'Chorus ideas',
		preview: 'Try the melody a third higher on the last line.',
		date: 'Yesterday',
		tags: ['Music', 'Ideas']
	})

	chorusNote.isPinned = true

	const groceriesNote = buildSimpleNote({
		id: 'n3',
		title: 'Groceries',
		preview: 'Oat milk, limes, rice, coffee filters.',
		date: 'Oct 6',
		tags: ['Home']
	})

	const appIdeasNote = buildSimpleNote({
		id: 'n4',
		title: 'App ideas',
		preview: 'A chord builder that starts from a bass line.',
		date: 'Oct 4',
		tags: ['Ideas']
	})

	const booksNote = buildSimpleNote({
		id: 'n5',
		title: 'Books to read',
		preview: 'Ask around for one good novel and one about sound.',
		date: 'Sep 29',
		tags: ['Home']
	})

	return [showcaseNote, chorusNote, groceriesNote, appIdeasNote, booksNote]
}
