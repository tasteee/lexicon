import { expect, test } from 'bun:test'
import { createEditor } from '../src/notes/notes-editor'
import type { EditorT } from '../src/notes/notes-editor'

type SetupT = {
	body: HTMLElement
	editor: EditorT
}

// Puts the caret inside the last line, the way a tap
// would, so the line tools act on it.
const placeCaretInLastLine = (body: HTMLElement, editor: EditorT) => {
	const lastLine = body.lastElementChild as Element
	const textNode = lastLine.querySelector('li') ?? lastLine
	const range = document.createRange()
	range.selectNodeContents(textNode)
	range.collapse(false)
	const selection = document.getSelection()
	selection?.removeAllRanges()
	selection?.addRange(range)
	editor.rememberSelection()
}

const setUp = (html: string): SetupT => {
	const body = document.createElement('div')
	body.contentEditable = 'true'
	body.innerHTML = html
	document.body.appendChild(body)
	const editor = createEditor(body)
	placeCaretInLastLine(body, editor)
	return { body, editor }
}

test('text size keeps the line text', () => {
	const setup = setUp('<p>hello</p><p>world</p>')
	setup.editor.cycleTextSize()
	expect(setup.body.innerHTML).toBe('<p>hello</p><h2 class="">world</h2>')
	placeCaretInLastLine(setup.body, setup.editor)
	setup.editor.cycleTextSize()
	expect(setup.body.innerHTML).toBe('<p>hello</p><h3 class="">world</h3>')
})

test('quote and callout keep the line text', () => {
	const setup = setUp('<p>world</p>')
	setup.editor.toggleQuote()
	expect(setup.body.textContent).toBe('world')
	expect(setup.body.firstElementChild?.localName).toBe('blockquote')
	setup.body.lastElementChild?.remove()
	placeCaretInLastLine(setup.body, setup.editor)
	setup.editor.cycleCallout()
	expect(setup.body.textContent).toBe('world')
	expect(setup.body.firstElementChild?.className).toBe('callout isNeutral')
})

test('a list turns back into lines with their text', () => {
	const setup = setUp('<p>world</p>')
	setup.editor.cycleList()
	expect(setup.body.innerHTML).toBe('<ul class=""><li>world</li></ul>')
	placeCaretInLastLine(setup.body, setup.editor)
	setup.editor.applyBlockKind('body')
	expect(setup.body.innerHTML).toBe('<p class="">world</p>')
})

test('a callout gets a blank line under it', () => {
	const setup = setUp('<p>one</p><p>two</p>')
	const firstLine = setup.body.firstElementChild as Element
	const range = document.createRange()
	range.selectNodeContents(firstLine)
	range.collapse(false)
	document.getSelection()?.removeAllRanges()
	document.getSelection()?.addRange(range)
	setup.editor.rememberSelection()
	setup.editor.cycleCallout()
	const expectedHtml = '<div class="callout isNeutral">one</div><p><br></p><p>two</p>'
	expect(setup.body.innerHTML).toBe(expectedHtml)
	setup.editor.cycleCallout()
	expect(setup.body.querySelectorAll('p').length).toBe(2)
})

test('a note never ends in a callout', () => {
	const setup = setUp('<p>world</p>')
	setup.editor.cycleCallout()
	expect(setup.body.innerHTML).toBe('<div class="callout isNeutral">world</div><p><br></p>')
	setup.body.lastElementChild?.remove()
	setup.editor.ensureEndingLine()
	expect(setup.body.lastElementChild?.localName).toBe('p')
})

const placeCaretIn = (element: Element, editor: EditorT) => {
	const range = document.createRange()
	range.selectNodeContents(element)
	range.collapse(false)
	document.getSelection()?.removeAllRanges()
	document.getSelection()?.addRange(range)
	editor.rememberSelection()
}

test('a new empty line drops bold, italic, underline and strike', () => {
	const startingHtml = '<p><b><i>bold</i></b></p><p><b><i><u><strike><span class="mark isBold"><br></span></strike></u></i></b></p>'
	const setup = setUp(startingHtml)
	placeCaretIn(setup.body.lastElementChild as Element, setup.editor)
	setup.editor.clearFormattingOnNewLine()
	expect(setup.body.innerHTML).toBe('<p><b><i>bold</i></b></p><p><br></p>')
})

test('text moved down by Enter keeps its styling', () => {
	const startingHtml = '<p><b>one</b></p><p><b>two</b></p>'
	const setup = setUp(startingHtml)
	placeCaretIn(setup.body.lastElementChild as Element, setup.editor)
	setup.editor.clearFormattingOnNewLine()
	expect(setup.body.innerHTML).toBe(startingHtml)
})

const selectBetween = (startNode: Node, startOffset: number, endNode: Node, endOffset: number, editor: EditorT) => {
	const range = document.createRange()
	range.setStart(startNode, startOffset)
	range.setEnd(endNode, endOffset)
	document.getSelection()?.removeAllRanges()
	document.getSelection()?.addRange(range)
	editor.rememberSelection()
}

test('coloring a whole selected line keeps the lines as they were', () => {
	const setup = setUp('<p>hello</p><p>world</p>')
	const firstLine = setup.body.firstElementChild as Element
	const secondLine = setup.body.lastElementChild as Element
	selectBetween(firstLine.firstChild as Node, 0, secondLine, 0, setup.editor)
	setup.editor.applyMark('isRed')
	expect(setup.body.innerHTML).toBe('<p><span class="mark isRed">hello</span></p><p>world</p>')
})

test('coloring part of two lines wraps each part on its own line', () => {
	const setup = setUp('<p>hello</p><p>world</p>')
	const firstText = setup.body.firstElementChild?.firstChild as Node
	const secondText = setup.body.lastElementChild?.firstChild as Node
	selectBetween(firstText, 2, secondText, 3, setup.editor)
	setup.editor.applyMark('isBlue')
	const expectedHtml = '<p>he<span class="mark isBlue">llo</span></p><p><span class="mark isBlue">wor</span>ld</p>'
	expect(setup.body.innerHTML).toBe(expectedHtml)
})

test('a new empty line drops the color mark', () => {
	const setup = setUp('<p><span class="mark isRed">red</span></p><p><span class="mark isRed"><br></span></p>')
	placeCaretIn(setup.body.lastElementChild as Element, setup.editor)
	setup.editor.clearFormattingOnNewLine()
	expect(setup.body.innerHTML).toBe('<p><span class="mark isRed">red</span></p><p><br></p>')
})

test('typing sheds a color the browser carried over', () => {
	const setup = setUp('<p><span class="mark isRed">red</span></p><p><span style="color: red;">hi</span></p>')
	const typedText = setup.body.lastElementChild?.firstElementChild?.firstChild as Node
	selectBetween(typedText, 2, typedText, 2, setup.editor)
	setup.editor.removeBrowserStyling()
	expect(setup.body.innerHTML).toBe('<p><span class="mark isRed">red</span></p><p>hi</p>')
	expect(document.getSelection()?.anchorOffset).toBe(2)
})

test('tapping under the last line lands on a blank line', () => {
	const setup = setUp('<p>words</p>')
	setup.editor.focusEndOfNote()
	expect(setup.body.innerHTML).toBe('<p>words</p><p><br></p>')
	setup.editor.focusEndOfNote()
	expect(setup.body.innerHTML).toBe('<p>words</p><p><br></p>')
})

const buildFileBlock = (): Element => {
	const element = document.createElement('div')
	element.className = 'embed'
	element.setAttribute('contenteditable', 'false')
	return element
}

test('files go above an empty line and keep it for typing', () => {
	const setup = setUp('<p>hello</p><p><br></p>')
	setup.editor.insertMedia([buildFileBlock()])
	expect(setup.body.innerHTML).toBe('<p>hello</p><div class="embed" contenteditable="false"></div><p><br></p>')
})

test('files go below a line with text, with a fresh line after', () => {
	const setup = setUp('<p>hello</p>')
	setup.editor.insertMedia([buildFileBlock(), buildFileBlock()])
	const tags = [...setup.body.children].map((child) => child.localName)
	expect(tags).toEqual(['p', 'div', 'div', 'p'])
	expect(setup.body.firstElementChild?.textContent).toBe('hello')
})
