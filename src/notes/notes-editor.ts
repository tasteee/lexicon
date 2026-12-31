import { checkBoxHtml } from './notes-data'
import { getOpenableAddress } from './note-links'

type BlockKindT = {
	tag: string
	className: string
	isList: boolean
}

const blockKinds: Record<string, BlockKindT> = {
	title: { tag: 'h2', className: '', isList: false },
	heading: { tag: 'h3', className: '', isList: false },
	subheading: { tag: 'h4', className: '', isList: false },
	body: { tag: 'p', className: '', isList: false },
	small: { tag: 'p', className: 'isSmall', isList: false },
	quote: { tag: 'blockquote', className: '', isList: false },
	calloutNeutral: { tag: 'div', className: 'callout isNeutral', isList: false },
	calloutRed: { tag: 'div', className: 'callout isRed', isList: false },
	calloutYellow: { tag: 'div', className: 'callout isYellow', isList: false },
	calloutGreen: { tag: 'div', className: 'callout isGreen', isList: false },
	bullets: { tag: 'ul', className: '', isList: true },
	numbers: { tag: 'ol', className: '', isList: true },
	checklist: { tag: 'ul', className: 'isChecklist', isList: true }
}

// Each tap on a bar button moves the line one step
// along its cycle. The last step is always plain body.
const textSizeCycle = ['body', 'title', 'heading', 'subheading', 'small']
const listCycle = ['body', 'bullets', 'numbers', 'checklist']
const calloutCycle = ['body', 'calloutNeutral', 'calloutRed', 'calloutYellow', 'calloutGreen']

// Inline styling that a fresh line should not inherit:
// the browser's own bold, italic, underline and strike,
// plus the bar's weight and color marks.
const inlineFormatSelector = 'b, strong, i, em, u, s, strike, font, span.mark, span[style]'
const typingStyleCommands = ['bold', 'italic', 'underline', 'strikeThrough']

// Tags only a browser makes, when it carries a look like a
// color onto new text. The app's own marks are classes.
const browserStyleSelector = 'font, span[style]:not(.mark)'

// Blocks that hold no text of their own: files and
// dividers. Line tools leave them alone.
const fixedBlockSelector = '.embed, lexicon-media, hr'

type CaretPositionLikeT = { offsetNode: Node; offset: number }

type PointDocumentT = Document & {
	caretPositionFromPoint?: (x: number, y: number) => CaretPositionLikeT | null
	caretRangeFromPoint?: (x: number, y: number) => Range | null
}

// Firefox has caretPositionFromPoint, Safari and Chrome
// caretRangeFromPoint.
const getRangeAtPoint = (x: number, y: number): Range | undefined => {
	const pointDocument = document as PointDocumentT
	const position = pointDocument.caretPositionFromPoint?.(x, y)

	if (position) {
		const range = document.createRange()
		range.setStart(position.offsetNode, position.offset)
		range.collapse(true)
		return range
	}

	return pointDocument.caretRangeFromPoint?.(x, y) ?? undefined
}

export type EditorT = {
	rememberSelection: () => boolean | undefined
	forgetSelection: () => void
	applyMark: (markClass: string) => void
	applyCommand: (commandName: string) => void
	applyLink: (linkAddress: string) => void
	removeLink: (linkElement: HTMLAnchorElement) => void
	applyBlockKind: (kindName: string) => void
	insertMedia: (mediaElements: Element[]) => void
	placeCaretAtPoint: (x: number, y: number) => boolean
	cycleTextSize: () => void
	cycleList: () => void
	cycleCallout: () => void
	toggleQuote: () => void
	insertDivider: () => void
	focusCaret: () => void
	handleEnterKey: () => boolean
	ensureEndingLine: () => void
	clearFormattingOnNewLine: () => void
	removeBrowserStyling: () => void
	focusEndOfNote: () => void
}

// Holds the editing logic for one editable element.
// Tool buttons live outside it, so the last selection
// inside the body is remembered and restored.
export const createEditor = (bodyElement: HTMLElement): EditorT => {
	const state: { savedRange: Range | null } = { savedRange: null }

	// Returns whether text is selected in the body, or
	// undefined when the selection is somewhere else.
	const rememberSelection = (): boolean | undefined => {
		const selection = document.getSelection()
		const hasRange = selection !== null && selection.rangeCount > 0
		if (!hasRange) return undefined
		const range = selection.getRangeAt(0)
		const isInsideBody = bodyElement.contains(range.commonAncestorContainer)
		if (!isInsideBody) return undefined
		state.savedRange = range.cloneRange()
		return !range.collapsed
	}

	const forgetSelection = () => {
		state.savedRange = null
	}

	const restoreSelection = (): Selection | null => {
		const selection = document.getSelection()
		if (!selection || !state.savedRange) return selection
		selection.removeAllRanges()
		selection.addRange(state.savedRange)
		return selection
	}

	const collectTextNodes = (node: Node): Text[] => {
		if (node instanceof Text) return [node]
		const textNodes: Text[] = []
		for (const childNode of node.childNodes) textNodes.push(...collectTextNodes(childNode))
		return textNodes
	}

	// Text that sits between lines, or inside a check box
	// or embed, is not part of what the person wrote.
	const checkIsWritableText = (textNode: Text): boolean => {
		const parentElement = textNode.parentElement
		if (!parentElement) return false
		const isBetweenLines = parentElement === bodyElement || parentElement.matches('ul, ol')
		if (isBetweenLines) return false
		const isLocked = parentElement.closest('[contenteditable="false"]') !== null
		return !isLocked
	}

	// Splits off the part of a text node that the range
	// covers, and returns it. Empty when nothing is covered.
	const takeSelectedPart = (textNode: Text, range: Range): Text | undefined => {
		const isStartNode = textNode === range.startContainer
		const isEndNode = textNode === range.endContainer
		const startOffset = isStartNode ? range.startOffset : 0
		const endOffset = isEndNode ? range.endOffset : textNode.length
		const isEmpty = startOffset >= endOffset
		if (isEmpty) return undefined
		const selectedNode = startOffset > 0 ? textNode.splitText(startOffset) : textNode
		const selectedLength = endOffset - startOffset
		const hasTail = selectedLength < selectedNode.length
		if (hasTail) selectedNode.splitText(selectedLength)
		return selectedNode
	}

	const wrapInMark = (textNode: Text, markClass: string): Element => {
		const markElement = document.createElement('span')
		markElement.className = `mark ${markClass}`
		textNode.replaceWith(markElement)
		markElement.appendChild(textNode)
		return markElement
	}

	// Wraps only the selected text, one piece per text node.
	// Wrapping the whole range at once pulled whole lines
	// into the mark, which nested lines and added space.
	const applyMark = (markClass: string) => {
		const selection = restoreSelection()
		const hasRange = selection !== null && selection.rangeCount > 0
		if (!hasRange) return
		const range = selection.getRangeAt(0)
		if (range.collapsed) return
		const allTextNodes = collectTextNodes(range.commonAncestorContainer)
		const touchedTextNodes = allTextNodes.filter((textNode) => range.intersectsNode(textNode))
		const writableTextNodes = touchedTextNodes.filter(checkIsWritableText)
		const selectedParts = writableTextNodes.map((textNode) => takeSelectedPart(textNode, range))
		const markElements: Element[] = []

		for (const selectedPart of selectedParts) {
			if (!selectedPart) continue
			markElements.push(wrapInMark(selectedPart, markClass))
		}

		const firstMark = markElements[0]
		const lastMark = markElements[markElements.length - 1]
		if (!firstMark || !lastMark) return
		const markedRange = document.createRange()
		markedRange.setStartBefore(firstMark)
		markedRange.setEndAfter(lastMark)
		selection.removeAllRanges()
		selection.addRange(markedRange)
		state.savedRange = markedRange.cloneRange()
	}

	const applyCommand = (commandName: string) => {
		restoreSelection()
		document.execCommand(commandName)
	}

	// "example.com" is saved as "https://example.com", so
	// the link opens the site and not a page of this app.
	const applyLink = (linkAddress: string) => {
		const address = getOpenableAddress(linkAddress)
		const isOpenable = address !== ''
		if (!isOpenable) return
		restoreSelection()
		document.execCommand('createLink', false, address)
	}

	// Keeps the link's text in place and drops the link,
	// with the caret left at the end of that text.
	const removeLink = (linkElement: HTMLAnchorElement) => {
		const isInBody = bodyElement.contains(linkElement)
		if (!isInBody) return
		const childNodes = [...linkElement.childNodes]
		const lastChild = childNodes[childNodes.length - 1]
		linkElement.replaceWith(...childNodes)
		if (!lastChild) return
		const range = document.createRange()
		range.setStartAfter(lastChild)
		range.collapse(true)
		const selection = document.getSelection()
		selection?.removeAllRanges()
		selection?.addRange(range)
		state.savedRange = range.cloneRange()
	}

	const getCurrentBlock = (): Element | undefined => {
		const blocks = [...bodyElement.children]
		const lastBlock = blocks[blocks.length - 1]
		if (!state.savedRange) return lastBlock
		const startNode = state.savedRange.startContainer
		const currentBlock = blocks.find((block) => block.contains(startNode))
		return currentBlock ?? lastBlock
	}

	// A list yields one line per item, so changing its
	// kind keeps every item.
	const getBlockLines = (block: Element): Element[] => {
		const isList = block.matches('ul, ol')
		if (isList) return [...block.children]
		return [block]
	}

	const moveLineContent = (sourceElement: Element, targetElement: Element) => {
		const childNodes = [...sourceElement.childNodes]

		for (const childNode of childNodes) {
			const isCheckBox = childNode instanceof Element && childNode.classList.contains('check-box')
			if (isCheckBox) continue
			targetElement.appendChild(childNode)
		}
	}

	const buildBlock = (kind: BlockKindT, lineElement: Element): Element => {
		const blockElement = document.createElement(kind.tag)
		blockElement.className = kind.className
		moveLineContent(lineElement, blockElement)
		return blockElement
	}

	const buildListItem = (kind: BlockKindT, lineElement: Element): Element => {
		const itemElement = document.createElement('li')
		const isChecklist = kind.className === 'isChecklist'
		if (isChecklist) itemElement.innerHTML = checkBoxHtml
		moveLineContent(lineElement, itemElement)
		return itemElement
	}

	const buildList = (kind: BlockKindT, lineElements: Element[]): Element => {
		const listElement = document.createElement(kind.tag)
		listElement.className = kind.className
		for (const lineElement of lineElements) listElement.appendChild(buildListItem(kind, lineElement))
		return listElement
	}

	const placeCaretAtEnd = (element: Element) => {
		const range = document.createRange()
		range.selectNodeContents(element)
		range.collapse(false)
		state.savedRange = range
	}

	// Puts the typing caret back where the editor last
	// left it, so typing can carry on after a tool is used.
	const focusCaret = () => {
		bodyElement.focus({ preventScroll: true })
		restoreSelection()
	}

	const buildEmptyParagraph = (): Element => {
		const paragraphElement = document.createElement('p')
		paragraphElement.appendChild(document.createElement('br'))
		return paragraphElement
	}

	const moveCaretInto = (element: Element) => {
		placeCaretAtEnd(element)
		// An empty line holds only a line break. The caret
		// goes before it, not after.
		const lastNode = element.lastChild
		const endsWithBreak = lastNode instanceof HTMLBRElement
		if (endsWithBreak && state.savedRange) state.savedRange.setEndBefore(lastNode)
		if (endsWithBreak && state.savedRange) state.savedRange.collapse(false)
		restoreSelection()
		element.scrollIntoView({ block: 'nearest' })
	}

	const getCaretRange = (): Range | undefined => {
		const selection = document.getSelection()
		const hasRange = selection !== null && selection.rangeCount > 0
		if (!hasRange) return undefined
		const range = selection.getRangeAt(0)
		const isInsideBody = bodyElement.contains(range.commonAncestorContainer)
		if (!isInsideBody) return undefined
		return range
	}

	const findAncestor = (node: Node, selector: string): Element | null => {
		const element = node instanceof Element ? node : node.parentElement
		if (!element) return null
		const ancestor = element.closest(selector)
		const isInsideBody = ancestor !== null && bodyElement.contains(ancestor)
		return isInsideBody ? ancestor : null
	}

	// Enter in a quote leaves the quote for a plain line.
	const exitQuote = (quoteElement: Element) => {
		const paragraphElement = buildEmptyParagraph()
		quoteElement.after(paragraphElement)
		moveCaretInto(paragraphElement)
	}

	// Enter on an empty checklist item ends the list.
	const exitChecklist = (itemElement: Element, listElement: Element) => {
		const paragraphElement = buildEmptyParagraph()
		listElement.after(paragraphElement)
		itemElement.remove()
		const isListEmpty = listElement.children.length === 0
		if (isListEmpty) listElement.remove()
		moveCaretInto(paragraphElement)
	}

	// Enter on a filled item starts the next one. Text
	// after the caret moves down with it.
	const addChecklistItem = (itemElement: Element, range: Range) => {
		range.deleteContents()
		const tailRange = document.createRange()
		tailRange.setStart(range.endContainer, range.endOffset)
		tailRange.setEndAfter(itemElement.lastChild ?? itemElement)
		const tailContent = tailRange.extractContents()
		const newItemElement = document.createElement('li')
		newItemElement.innerHTML = checkBoxHtml
		newItemElement.appendChild(tailContent)
		const hasText = (newItemElement.textContent ?? '').trim() !== ''
		if (!hasText) newItemElement.appendChild(document.createElement('br'))
		itemElement.after(newItemElement)
		const caretRange = document.createRange()
		caretRange.setStart(newItemElement, 1)
		caretRange.collapse(true)
		state.savedRange = caretRange
		restoreSelection()
		newItemElement.scrollIntoView({ block: 'nearest' })
	}

	const handleChecklistEnter = (itemElement: Element, range: Range) => {
		const listElement = itemElement.parentElement
		if (!listElement) return
		const isEmptyItem = (itemElement.textContent ?? '').trim() === ''
		if (isEmptyItem) return exitChecklist(itemElement, listElement)
		addChecklistItem(itemElement, range)
	}

	// Returns true when Enter was handled here, so the
	// browser's own line break should be cancelled.
	const handleEnterKey = (): boolean => {
		const range = getCaretRange()
		if (!range) return false
		const quoteElement = findAncestor(range.startContainer, 'blockquote')

		if (quoteElement) {
			exitQuote(quoteElement)
			return true
		}

		const itemElement = findAncestor(range.startContainer, 'ul.isChecklist > li')
		if (!itemElement) return false
		handleChecklistEnter(itemElement, range)
		return true
	}

	// Builds only the shape that's needed. Building both
	// moved the line's text into a list that was thrown
	// away, which emptied every non-list line.
	const buildNewElements = (kind: BlockKindT, lineElements: Element[]): Element[] => {
		if (kind.isList) return [buildList(kind, lineElements)]
		return lineElements.map((lineElement) => buildBlock(kind, lineElement))
	}

	// The line the caret sits on: a list item, or else
	// the top-level block around it.
	const getCaretLine = (node: Node): Element | undefined => {
		const itemElement = findAncestor(node, 'li')
		if (itemElement) return itemElement
		const blocks = [...bodyElement.children]
		return blocks.find((block) => block.contains(node))
	}

	const unwrapElement = (element: Element) => {
		element.replaceWith(...element.childNodes)
	}

	// The browser remembers bold and the like as a typing
	// style even on an empty line. Each one still on is
	// switched off so the next letters come out plain.
	const turnOffTypingStyles = () => {
		const canQuery = typeof document.queryCommandState === 'function'
		if (!canQuery) return

		for (const command of typingStyleCommands) {
			const isOn = document.queryCommandState(command)
			if (isOn) document.execCommand(command)
		}
	}

	// Runs right after Enter. A new empty line starts with
	// no inline styling. Text that moved down with Enter
	// keeps the styling it already had.
	const clearFormattingOnNewLine = () => {
		const range = getCaretRange()
		if (!range) return
		const lineElement = getCaretLine(range.startContainer)
		if (!lineElement) return
		const hasText = (lineElement.textContent ?? '').trim() !== ''
		if (hasText) return
		const formatElements = [...lineElement.querySelectorAll(inlineFormatSelector)]
		for (const formatElement of formatElements) unwrapElement(formatElement)
		const hasBreak = lineElement.querySelector('br') !== null
		if (!hasBreak) lineElement.appendChild(document.createElement('br'))
		moveCaretInto(lineElement)
		const isHeading = lineElement.matches('h2, h3, h4')
		if (isHeading) return
		turnOffTypingStyles()
	}

	// Runs as letters are typed. When a browser has wrapped
	// them in its own styled tag, the tag is taken off and
	// the caret stays where it was.
	const removeBrowserStyling = () => {
		const range = getCaretRange()
		if (!range) return
		const lineElement = getCaretLine(range.startContainer)
		if (!lineElement) return
		const styledElements = [...lineElement.querySelectorAll(browserStyleSelector)]
		const hasStyledElements = styledElements.length > 0
		if (!hasStyledElements) return
		const caretNode = range.startContainer
		const caretOffset = range.startOffset
		for (const styledElement of styledElements) unwrapElement(styledElement)
		const isCaretNodeKept = bodyElement.contains(caretNode)
		if (!isCaretNodeKept) return moveCaretInto(lineElement)
		const caretRange = document.createRange()
		caretRange.setStart(caretNode, caretOffset)
		caretRange.collapse(true)
		state.savedRange = caretRange
		restoreSelection()
	}

	const checkIsBlankLine = (element: Element | null): boolean => {
		if (!element) return false
		const isPlainParagraph = element.localName === 'p' && element.className.trim() === ''
		const hasText = (element.textContent ?? '').trim() !== ''
		return isPlainParagraph && !hasText
	}

	// Tapping the space under the last line lands on a
	// fresh blank line, whatever the last line is. A blank
	// last line is reused, so taps don't pile up lines.
	const focusEndOfNote = () => {
		const lastBlock = bodyElement.lastElementChild
		const isLastLineBlank = checkIsBlankLine(lastBlock)
		const blankLine = isLastLineBlank && lastBlock ? lastBlock : buildEmptyParagraph()
		if (!isLastLineBlank) bodyElement.append(blankLine)
		bodyElement.focus({ preventScroll: true })
		moveCaretInto(blankLine)
	}

	// A callout keeps a blank line under it, so there is
	// always a spot to tap below the box and leave it.
	const ensureLineAfterCallout = (element: Element) => {
		const isCallout = element.matches('.callout')
		if (!isCallout) return
		const hasBlankLineAfter = checkIsBlankLine(element.nextElementSibling)
		if (hasBlankLineAfter) return
		element.after(buildEmptyParagraph())
	}

	// A note that ends in a box (callout or quote) gets a
	// blank last line, so the box is never a dead end.
	const ensureEndingLine = () => {
		const lastBlock = bodyElement.lastElementChild
		if (!lastBlock) return
		const isBox = lastBlock.matches('.callout, blockquote')
		if (!isBox) return
		bodyElement.append(buildEmptyParagraph())
	}

	const applyBlockKind = (kindName: string) => {
		const block = getCurrentBlock()
		const kind = blockKinds[kindName]
		if (!block || !kind) return
		const isFixedBlock = block.matches(fixedBlockSelector)
		if (isFixedBlock) return
		const lineElements = getBlockLines(block)
		const newElements = buildNewElements(kind, lineElements)
		block.replaceWith(...newElements)
		const lastElement = newElements[newElements.length - 1]
		if (lastElement) ensureLineAfterCallout(lastElement)
		ensureEndingLine()
		// In a list the caret belongs in the last item.
		const lastListItem = lastElement?.lastElementChild ?? undefined
		const lastItem = kind.isList ? lastListItem : undefined
		const caretTarget = lastItem ?? lastElement
		if (caretTarget) placeCaretAtEnd(caretTarget)
		focusCaret()
	}

	const checkIsKind = (block: Element, kindName: string): boolean => {
		const kind = blockKinds[kindName]
		if (!kind) return false
		const hasTag = block.localName === kind.tag
		const hasClassName = block.className.trim() === kind.className
		return hasTag && hasClassName
	}

	const getBlockKindName = (block: Element): string => {
		const kindNames = Object.keys(blockKinds)
		const kindName = kindNames.find((name) => checkIsKind(block, name))
		return kindName ?? 'body'
	}

	// Moves the current line to the next kind in a cycle.
	// A line that is not in the cycle starts at its
	// first real step.
	const cycleBlockKind = (cycle: string[]) => {
		const block = getCurrentBlock()
		if (!block) return
		const currentIndex = cycle.indexOf(getBlockKindName(block))
		const nextIndex = (currentIndex + 1) % cycle.length
		const isOutsideCycle = currentIndex === -1
		const firstRealKindName = cycle[1]
		const followingKindName = cycle[nextIndex]
		const nextKindName = isOutsideCycle ? firstRealKindName : followingKindName
		if (nextKindName) applyBlockKind(nextKindName)
	}

	const cycleTextSize = () => cycleBlockKind(textSizeCycle)
	const cycleList = () => cycleBlockKind(listCycle)
	const cycleCallout = () => cycleBlockKind(calloutCycle)

	const toggleQuote = () => {
		const block = getCurrentBlock()
		if (!block) return
		const isQuote = getBlockKindName(block) === 'quote'
		const nextKindName = isQuote ? 'body' : 'quote'
		applyBlockKind(nextKindName)
	}

	// An empty line becomes the divider's landing spot:
	// the divider goes above it. A line with text keeps
	// its place and gets the divider below.
	const insertDivider = () => {
		const dividerElement = document.createElement('hr')
		const block = getCurrentBlock()
		const isFixedBlock = block !== undefined && block.matches(fixedBlockSelector)
		const hasText = block !== undefined && (block.textContent ?? '').trim() !== ''
		const isEmptyLine = block !== undefined && !isFixedBlock && !hasText

		if (isEmptyLine) {
			block.before(dividerElement)
			moveCaretInto(block)
			return focusCaret()
		}

		const paragraphElement = buildEmptyParagraph()
		if (block) block.after(dividerElement, paragraphElement)
		if (!block) bodyElement.append(dividerElement, paragraphElement)
		moveCaretInto(paragraphElement)
		focusCaret()
	}

	// Files go in as blocks of their own. An empty line
	// keeps its place under them, so typing carries on
	// right below. A line with text gets them after it,
	// with a fresh line to land on.
	const insertMedia = (mediaElements: Element[]) => {
		const firstElement = mediaElements[0]
		if (!firstElement) return
		const block = getCurrentBlock()
		const isEmptyLine = checkIsBlankLine(block ?? null)

		if (block && isEmptyLine) {
			block.before(...mediaElements)
			moveCaretInto(block)
			firstElement.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
			return
		}

		const paragraphElement = buildEmptyParagraph()
		if (block) block.after(...mediaElements, paragraphElement)
		if (!block) bodyElement.append(...mediaElements, paragraphElement)
		moveCaretInto(paragraphElement)
		firstElement.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
	}

	// A drop lands where the pointer is. Returns false when
	// that spot isn't inside the note body.
	const placeCaretAtPoint = (x: number, y: number): boolean => {
		const range = getRangeAtPoint(x, y)
		if (!range) return false
		const isInsideBody = bodyElement.contains(range.startContainer)
		if (!isInsideBody) return false
		const isBetweenBlocks = range.startContainer === bodyElement
		const blocks = [...bodyElement.children]
		const blockBefore = blocks[range.startOffset - 1] ?? blocks[0]
		if (isBetweenBlocks && blockBefore) range.selectNodeContents(blockBefore)
		if (isBetweenBlocks) range.collapse(false)
		state.savedRange = range
		return true
	}

	return {
		rememberSelection,
		forgetSelection,
		applyMark,
		applyCommand,
		applyLink,
		removeLink,
		applyBlockKind,
		insertMedia,
		placeCaretAtPoint,
		cycleTextSize,
		cycleList,
		cycleCallout,
		toggleQuote,
		insertDivider,
		focusCaret,
		handleEnterKey,
		ensureEndingLine,
		clearFormattingOnNewLine,
		removeBrowserStyling,
		focusEndOfNote
	}
}
