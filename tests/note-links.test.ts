import { expect, test } from 'bun:test'
import { createEditor } from '../src/notes/notes-editor'
import { findLinkAtSelection, getOpenableAddress, getShortAddress } from '../src/notes/note-links'

test('web, mail and phone addresses open as they are', () => {
	expect(getOpenableAddress('https://example.com/a')).toBe('https://example.com/a')
	expect(getOpenableAddress(' http://example.com ')).toBe('http://example.com')
	expect(getOpenableAddress('mailto:ana@example.com')).toBe('mailto:ana@example.com')
	expect(getOpenableAddress('tel:+15550100')).toBe('tel:+15550100')
})

test('an address with no scheme opens as https', () => {
	expect(getOpenableAddress('example.com/page')).toBe('https://example.com/page')
	expect(getOpenableAddress('www.example.com')).toBe('https://www.example.com')
	expect(getOpenableAddress('//example.com')).toBe('https://example.com')
})

test('script and other addresses never open', () => {
	expect(getOpenableAddress('javascript:alert(1)')).toBe('')
	expect(getOpenableAddress(' JavaScript:alert(1)')).toBe('')
	expect(getOpenableAddress('data:text/html,hi')).toBe('')
	expect(getOpenableAddress('')).toBe('')
})

test('the short address drops the scheme and www', () => {
	expect(getShortAddress('https://www.example.com/')).toBe('example.com')
	expect(getShortAddress('https://example.com/page')).toBe('example.com/page')
	expect(getShortAddress('mailto:ana@example.com')).toBe('ana@example.com')
})

const placeCaretIn = (node: Node, offset: number) => {
	const range = document.createRange()
	range.setStart(node, offset)
	range.collapse(true)
	const selection = document.getSelection()
	selection?.removeAllRanges()
	selection?.addRange(range)
}

test('the link the caret is in is found', () => {
	const body = document.createElement('div')
	body.contentEditable = 'true'
	body.innerHTML = '<p>see <a href="https://example.com">this site</a> now</p>'
	document.body.appendChild(body)
	const linkText = body.querySelector('a')?.firstChild as Text
	placeCaretIn(linkText, 3)
	expect(findLinkAtSelection(body)?.getAttribute('href')).toBe('https://example.com')
	const plainText = body.querySelector('p')?.firstChild as Text
	placeCaretIn(plainText, 1)
	expect(findLinkAtSelection(body)).toBeUndefined()
	body.remove()
})

test('removing a link keeps its text', () => {
	const body = document.createElement('div')
	body.contentEditable = 'true'
	body.innerHTML = '<p>see <a href="https://example.com">this <b>site</b></a> now</p>'
	document.body.appendChild(body)
	const editor = createEditor(body)
	const link = body.querySelector('a') as HTMLAnchorElement
	editor.removeLink(link)
	expect(body.innerHTML).toBe('<p>see this <b>site</b> now</p>')
	body.remove()
})
