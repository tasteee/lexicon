import { describe, expect, test } from 'bun:test'
import * as Y from 'yjs'
import { morphToHtml } from '../src/notes/dom-morph'
import { applyTextChange, bindBodyToText, bindInputToText } from '../src/notes/text-binding'

// Two docs that pass every update to each other, like two
// phones in the same note.
const createLinkedDocs = () => {
	const firstDoc = new Y.Doc()
	const secondDoc = new Y.Doc()
	firstDoc.on('update', (update: Uint8Array, origin: unknown) => {
		const isFromPeer = origin === 'peer'
		if (!isFromPeer) Y.applyUpdate(secondDoc, update, 'peer')
	})
	secondDoc.on('update', (update: Uint8Array, origin: unknown) => {
		const isFromPeer = origin === 'peer'
		if (!isFromPeer) Y.applyUpdate(firstDoc, update, 'peer')
	})
	return { firstDoc, secondDoc }
}

const flushMutations = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('applyTextChange', () => {
	test('keeps a concurrent edit made elsewhere', () => {
		const firstDoc = new Y.Doc()
		const secondDoc = new Y.Doc()
		firstDoc.getText('body').insert(0, '<p>one</p><p>two</p>')
		Y.applyUpdate(secondDoc, Y.encodeStateAsUpdate(firstDoc))

		applyTextChange(firstDoc.getText('body'), '<p>one!</p><p>two</p>')
		applyTextChange(secondDoc.getText('body'), '<p>one</p><p>two?</p>')
		Y.applyUpdate(firstDoc, Y.encodeStateAsUpdate(secondDoc))
		Y.applyUpdate(secondDoc, Y.encodeStateAsUpdate(firstDoc))

		expect(firstDoc.getText('body').toString()).toBe('<p>one!</p><p>two?</p>')
		expect(secondDoc.getText('body').toString()).toBe('<p>one!</p><p>two?</p>')
	})
})

describe('morphToHtml', () => {
	test('keeps untouched nodes so the caret stays put', () => {
		const element = document.createElement('div')
		element.innerHTML = '<p>first</p><p>second</p>'
		const firstParagraph = element.firstChild
		const secondText = element.lastChild?.firstChild

		morphToHtml(element, '<h2>new</h2><p>first</p><p>second edited</p>')
		expect(element.innerHTML).toBe('<h2>new</h2><p>first</p><p>second edited</p>')
		expect(element.childNodes[1]).toBe(firstParagraph as ChildNode)
		expect(element.lastChild?.firstChild).toBe(secondText as ChildNode)
	})

	test('handles removed and swapped blocks', () => {
		const element = document.createElement('div')
		element.innerHTML = '<p>a</p><ul><li>b</li></ul><p class="isSmall">c</p>'
		morphToHtml(element, '<p>a</p><blockquote>b</blockquote>')
		expect(element.innerHTML).toBe('<p>a</p><blockquote>b</blockquote>')
	})
})

describe('bindBodyToText', () => {
	test('edits on one body show up in the other', async () => {
		const docs = createLinkedDocs()
		const firstBody = document.createElement('div')
		const secondBody = document.createElement('div')
		document.body.append(firstBody, secondBody)
		docs.firstDoc.getText('body').insert(0, '<p>hello</p>')
		bindBodyToText(firstBody, docs.firstDoc.getText('body'))
		bindBodyToText(secondBody, docs.secondDoc.getText('body'))
		expect(secondBody.innerHTML).toBe('<p>hello</p>')

		const firstText = firstBody.querySelector('p')?.firstChild as Text
		firstText.appendData(' world')
		await flushMutations()
		expect(secondBody.innerHTML).toBe('<p>hello world</p>')

		secondBody.insertAdjacentHTML('beforeend', '<ul class="isChecklist"><li>task</li></ul>')
		await flushMutations()
		expect(firstBody.innerHTML).toBe('<p>hello world</p><ul class="isChecklist"><li>task</li></ul>')

		secondBody.querySelector('li')?.classList.add('isChecked')
		await flushMutations()
		expect(firstBody.querySelector('li')?.className).toBe('isChecked')
		expect(docs.firstDoc.getText('body').toString()).toBe(docs.secondDoc.getText('body').toString())
	})

	test('a new note shows an empty paragraph to type in', () => {
		const body = document.createElement('div')
		bindBodyToText(body, new Y.Doc().getText('body'))
		expect(body.innerHTML).toBe('<p><br></p>')
	})
})

describe('bindInputToText', () => {
	test('keeps the caret in place when text lands before it', () => {
		const docs = createLinkedDocs()
		const firstInput = document.createElement('input')
		const secondInput = document.createElement('input')
		document.body.append(firstInput, secondInput)
		docs.firstDoc.getText('title').insert(0, 'Chorus ideas')
		bindInputToText(firstInput, docs.firstDoc.getText('title'))
		bindInputToText(secondInput, docs.secondDoc.getText('title'))

		secondInput.focus()
		secondInput.setSelectionRange(6, 6)
		firstInput.value = 'New Chorus ideas'
		firstInput.dispatchEvent(new Event('input'))

		expect(secondInput.value).toBe('New Chorus ideas')
		expect(secondInput.selectionStart).toBe(10)
	})
})
