// Links inside a note's body. The body is editable, so a
// tap on a link only places the caret. These helpers let
// the editor show an Open action for the link instead.

// Only these kinds of address ever open. Anything else,
// like a javascript: address from a pasted note, does not.
const openableSchemePattern = /^(https?:|mailto:|tel:)/i
const anySchemePattern = /^[a-z][a-z0-9+.-]*:/i

// Turns what someone typed into an address that opens.
// "example.com/page" becomes "https://example.com/page".
// Returns an empty string when it should never open.
export const getOpenableAddress = (rawAddress: string): string => {
	const address = rawAddress.trim()
	const isBlank = address === ''
	if (isBlank) return ''
	const isOpenable = openableSchemePattern.test(address)
	if (isOpenable) return address
	const hasOtherScheme = anySchemePattern.test(address)
	if (hasOtherScheme) return ''
	const withoutSlashes = address.replace(/^\/+/, '')
	return `https://${withoutSlashes}`
}

// "https://www.example.com/page" reads as "example.com/page".
export const getShortAddress = (address: string): string => {
	const withoutScheme = address.replace(/^(https?:\/\/|mailto:|tel:)/i, '')
	const withoutWww = withoutScheme.replace(/^www\./i, '')
	return withoutWww.replace(/\/$/, '')
}

// The link the caret or selection sits in, when the whole
// selection is inside one link in the body.
export const findLinkAtSelection = (bodyElement: HTMLElement): HTMLAnchorElement | undefined => {
	const selection = document.getSelection()
	const hasRange = selection !== null && selection.rangeCount > 0
	if (!hasRange) return undefined
	const range = selection.getRangeAt(0)
	const container = range.commonAncestorContainer
	const isInsideBody = bodyElement.contains(container)
	if (!isInsideBody) return undefined
	const element = container instanceof Element ? container : container.parentElement
	const link = element?.closest('a[href]')
	const isLinkInBody = link instanceof HTMLAnchorElement && bodyElement.contains(link)
	return isLinkInBody ? link : undefined
}

export const openLinkAddress = (rawAddress: string) => {
	const address = getOpenableAddress(rawAddress)
	const isOpenable = address !== ''
	if (!isOpenable) return
	window.open(address, '_blank', 'noopener,noreferrer')
}
