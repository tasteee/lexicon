// Base64url without padding, for tokens that travel in
// URLs and fragments.
export const encodeBase64Url = (bytes: Uint8Array): string => {
	const binaryText = String.fromCharCode(...bytes)
	const base64Text = btoa(binaryText)
	return base64Text.replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

export const decodeBase64Url = (text: string): Uint8Array => {
	const base64Text = text.replaceAll('-', '+').replaceAll('_', '/')
	const binaryText = atob(base64Text)
	return Uint8Array.from(binaryText, (character) => character.charCodeAt(0))
}

// Plain base64 for Yjs updates sent inside JSON bodies.
// Built in chunks so large notes don't overflow the stack.
export const encodeBase64 = (bytes: Uint8Array): string => {
	const chunkSize = 0x8000
	const chunks: string[] = []

	for (const start of rangeOfChunks(bytes.length, chunkSize)) {
		const chunk = bytes.subarray(start, start + chunkSize)
		chunks.push(String.fromCharCode(...chunk))
	}

	return btoa(chunks.join(''))
}

export const decodeBase64 = (text: string): Uint8Array => {
	const binaryText = atob(text)
	return Uint8Array.from(binaryText, (character) => character.charCodeAt(0))
}

const rangeOfChunks = (length: number, chunkSize: number): number[] => {
	const chunkCount = Math.ceil(length / chunkSize)
	return Array.from({ length: chunkCount }, (_, chunkNumber) => chunkNumber * chunkSize)
}

export const createRandomToken = (byteCount: number): string => {
	const bytes = crypto.getRandomValues(new Uint8Array(byteCount))
	return encodeBase64Url(bytes)
}
