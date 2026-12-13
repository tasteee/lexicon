// Brings a live element's children in line with new HTML
// while keeping every node that didn't change. Untouched
// nodes keep the caret and selection, so a collaborator's
// edit elsewhere in the note doesn't move yours.

const countMatchingStart = (liveNodes: ChildNode[], nextNodes: ChildNode[]): number => {
	const shorterLength = Math.min(liveNodes.length, nextNodes.length)
	const positions = Array.from({ length: shorterLength }, (_, position) => position)

	const firstDifference = positions.findIndex((position) => {
		const liveNode = liveNodes[position] as ChildNode
		const nextNode = nextNodes[position] as ChildNode
		return !liveNode.isEqualNode(nextNode)
	})

	const isAllMatching = firstDifference === -1
	return isAllMatching ? shorterLength : firstDifference
}

const countMatchingEnd = (liveNodes: ChildNode[], nextNodes: ChildNode[], matchingStart: number): number => {
	const roomLeft = Math.min(liveNodes.length, nextNodes.length) - matchingStart
	const offsets = Array.from({ length: roomLeft }, (_, offset) => offset + 1)

	const firstDifference = offsets.findIndex((offset) => {
		const liveNode = liveNodes[liveNodes.length - offset] as ChildNode
		const nextNode = nextNodes[nextNodes.length - offset] as ChildNode
		return !liveNode.isEqualNode(nextNode)
	})

	const isAllMatching = firstDifference === -1
	return isAllMatching ? roomLeft : firstDifference
}

// Changes only the middle of a text node, so carets
// before and after the change stay where they were.
const morphText = (liveText: CharacterData, nextValue: string) => {
	const liveValue = liveText.data
	const isSame = liveValue === nextValue
	if (isSame) return

	const shorterLength = Math.min(liveValue.length, nextValue.length)
	const positions = Array.from({ length: shorterLength }, (_, position) => position)
	const prefixEnd = positions.findIndex((position) => liveValue[position] !== nextValue[position])
	const prefixLength = prefixEnd === -1 ? shorterLength : prefixEnd

	const suffixRoom = shorterLength - prefixLength
	const suffixOffsets = Array.from({ length: suffixRoom }, (_, offset) => offset + 1)

	const suffixEnd = suffixOffsets.findIndex((offset) => {
		return liveValue[liveValue.length - offset] !== nextValue[nextValue.length - offset]
	})

	const suffixLength = suffixEnd === -1 ? suffixRoom : suffixEnd
	const removedLength = liveValue.length - prefixLength - suffixLength
	const insertedText = nextValue.slice(prefixLength, nextValue.length - suffixLength)
	liveText.replaceData(prefixLength, removedLength, insertedText)
}

const syncAttributes = (liveElement: Element, nextElement: Element) => {
	const staleNames = liveElement.getAttributeNames().filter((name) => !nextElement.hasAttribute(name))

	for (const name of staleNames) {
		liveElement.removeAttribute(name)
	}

	for (const name of nextElement.getAttributeNames()) {
		const nextValue = nextElement.getAttribute(name) ?? ''
		const isSameValue = liveElement.getAttribute(name) === nextValue
		if (!isSameValue) liveElement.setAttribute(name, nextValue)
	}
}

const checkCanMorph = (liveNode: ChildNode, nextNode: ChildNode): boolean => {
	const isSameType = liveNode.nodeType === nextNode.nodeType
	if (!isSameType) return false
	const isElement = liveNode instanceof Element
	if (!isElement) return true
	return liveNode.tagName === (nextNode as Element).tagName
}

const morphNode = (liveNode: ChildNode, nextNode: ChildNode) => {
	const canMorph = checkCanMorph(liveNode, nextNode)

	if (!canMorph) {
		liveNode.replaceWith(nextNode)
		return
	}

	const isText = liveNode instanceof CharacterData
	if (isText) return morphText(liveNode, (nextNode as CharacterData).data)

	syncAttributes(liveNode as Element, nextNode as Element)
	morphChildren(liveNode, nextNode)
}

type AlignCursorT = {
	live: number
	next: number
}

const findLaterMatch = (nodes: ChildNode[], afterIndex: number, target: ChildNode): number => {
	return nodes.findIndex((node, index) => index > afterIndex && node.isEqualNode(target))
}

// Walks both lists once. Equal nodes are kept. A node that
// shows up later on the other side means something was
// added or removed in between. Anything else is morphed in
// place.
const alignMiddle = (liveParent: Node, liveNodes: ChildNode[], nextNodes: ChildNode[], anchorNode: ChildNode | null) => {
	const cursor: AlignCursorT = { live: 0, next: 0 }
	const stepLimit = liveNodes.length + nextNodes.length

	for (const _ of Array.from({ length: stepLimit })) {
		const liveNode = liveNodes[cursor.live]
		const nextNode = nextNodes[cursor.next]
		const isDone = !liveNode && !nextNode
		if (isDone) break

		if (!liveNode) {
			liveParent.insertBefore(nextNode as ChildNode, anchorNode)
			cursor.next += 1
			continue
		}

		if (!nextNode) {
			liveNode.remove()
			cursor.live += 1
			continue
		}

		const isEqual = liveNode.isEqualNode(nextNode)

		if (isEqual) {
			cursor.live += 1
			cursor.next += 1
			continue
		}

		const isLiveNodeLater = findLaterMatch(nextNodes, cursor.next, liveNode) !== -1

		if (isLiveNodeLater) {
			liveParent.insertBefore(nextNode, liveNode)
			cursor.next += 1
			continue
		}

		const isNextNodeLater = findLaterMatch(liveNodes, cursor.live, nextNode) !== -1

		if (isNextNodeLater) {
			liveNode.remove()
			cursor.live += 1
			continue
		}

		morphNode(liveNode, nextNode)
		cursor.live += 1
		cursor.next += 1
	}
}

export const morphChildren = (liveParent: Node, nextParent: Node) => {
	const liveNodes = [...liveParent.childNodes]
	const nextNodes = [...nextParent.childNodes]
	const matchingStart = countMatchingStart(liveNodes, nextNodes)
	const matchingEnd = countMatchingEnd(liveNodes, nextNodes, matchingStart)
	const liveMiddle = liveNodes.slice(matchingStart, liveNodes.length - matchingEnd)
	const nextMiddle = nextNodes.slice(matchingStart, nextNodes.length - matchingEnd)
	const anchorNode = liveNodes[liveNodes.length - matchingEnd] ?? null
	alignMiddle(liveParent, liveMiddle, nextMiddle, anchorNode)
}

export const morphToHtml = (liveElement: Element, nextHtml: string) => {
	const template = document.createElement('template')
	template.innerHTML = nextHtml
	morphChildren(liveElement, template.content)
}
