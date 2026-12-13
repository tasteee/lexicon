import diff from 'fast-diff'
import type * as Y from 'yjs'
import { morphToHtml } from './dom-morph'

// Local edits carry this origin so the bindings can tell
// them from edits that arrive from other people.
export const localOrigin = 'lexicon-local'

type DeltaOpT = {
	insert?: unknown
	delete?: number
	retain?: number
}

// Turns "old string became new string" into the smallest
// inserts and deletes, so concurrent edits elsewhere in
// the text survive the merge.
export const applyTextChange = (yText: Y.Text, nextValue: string) => {
	const isDocGone = yText.doc?.isDestroyed === true
	if (isDocGone) return
	const previousValue = yText.toString()
	const isSame = previousValue === nextValue
	if (isSame) return
	const changes = diff(previousValue, nextValue)
	const cursor = { index: 0 }

	const applyChanges = () => {
		for (const change of changes) {
			const changeKind = change[0]
			const changeText = change[1]
			const isEqual = changeKind === diff.EQUAL
			const isInsert = changeKind === diff.INSERT
			if (isEqual) cursor.index += changeText.length
			if (isInsert) yText.insert(cursor.index, changeText)
			if (isInsert) cursor.index += changeText.length
			const isDelete = changeKind === diff.DELETE
			if (isDelete) yText.delete(cursor.index, changeText.length)
		}
	}

	const doc = yText.doc
	if (!doc) return applyChanges()
	doc.transact(applyChanges, localOrigin)
}

// Moves a caret index through a remote change.
const shiftIndexThroughDelta = (index: number, delta: DeltaOpT[]): number => {
	const tracker = { position: 0, index }

	for (const op of delta) {
		const isPast = tracker.position > tracker.index
		if (isPast) break
		const insertLength = typeof op.insert === 'string' ? op.insert.length : 0
		const deleteLength = op.delete ?? 0
		const retainLength = op.retain ?? 0
		tracker.position += retainLength

		const isInsertBeforeCaret = insertLength > 0 && tracker.position <= tracker.index
		if (isInsertBeforeCaret) tracker.index += insertLength
		tracker.position += insertLength

		const deletedBeforeCaret = Math.max(0, Math.min(deleteLength, tracker.index - tracker.position))
		tracker.index -= deletedBeforeCaret
	}

	return tracker.index
}

// Keeps a plain text input and a Y.Text in step.
export const bindInputToText = (inputElement: HTMLInputElement, yText: Y.Text): (() => void) => {
	inputElement.value = yText.toString()

	const handleInput = () => {
		applyTextChange(yText, inputElement.value)
	}

	const handleRemoteChange = (event: Y.YTextEvent, transaction: Y.Transaction) => {
		const isLocal = transaction.origin === localOrigin
		if (isLocal) return
		const isFocused = document.activeElement === inputElement
		const delta = event.delta as DeltaOpT[]
		const selectionStart = inputElement.selectionStart ?? 0
		const selectionEnd = inputElement.selectionEnd ?? 0
		inputElement.value = yText.toString()
		if (!isFocused) return
		const nextStart = shiftIndexThroughDelta(selectionStart, delta)
		const nextEnd = shiftIndexThroughDelta(selectionEnd, delta)
		inputElement.setSelectionRange(nextStart, nextEnd)
	}

	inputElement.addEventListener('input', handleInput)
	yText.observe(handleRemoteChange)

	const unbind = () => {
		inputElement.removeEventListener('input', handleInput)
		yText.unobserve(handleRemoteChange)
	}

	return unbind
}

const emptyBodyHtml = '<p><br></p>'

const observerOptions: MutationObserverInit = {
	childList: true,
	subtree: true,
	characterData: true,
	attributes: true
}

// Keeps a contenteditable element and a Y.Text of its HTML
// in step. Every DOM change is pushed right away, inside
// the mutation microtask, so it always lands before the
// next remote edit is applied.
export const bindBodyToText = (bodyElement: HTMLElement, yText: Y.Text): (() => void) => {
	const startingHtml = yText.toString()
	const hasContent = startingHtml !== ''
	bodyElement.innerHTML = hasContent ? startingHtml : emptyBodyHtml

	const pushLocalChange = () => {
		applyTextChange(yText, bodyElement.innerHTML)
	}

	const observer = new MutationObserver(pushLocalChange)

	const handleRemoteChange = (_event: Y.YTextEvent, transaction: Y.Transaction) => {
		const isLocal = transaction.origin === localOrigin
		if (isLocal) return
		observer.disconnect()
		morphToHtml(bodyElement, yText.toString())
		observer.takeRecords()
		observer.observe(bodyElement, observerOptions)
	}

	observer.observe(bodyElement, observerOptions)
	yText.observe(handleRemoteChange)

	const unbind = () => {
		pushLocalChange()
		observer.disconnect()
		yText.unobserve(handleRemoteChange)
	}

	return unbind
}
