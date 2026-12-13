// Plain base64 for Yjs updates inside JSON bodies. Built in
// chunks so large notes don't overflow the call stack.
const chunkSize = 0x8000

export const encodeBase64 = (bytes: Uint8Array): string => {
	const chunkCount = Math.ceil(bytes.length / chunkSize)
	const chunkStarts = Array.from({ length: chunkCount }, (_, chunkNumber) => chunkNumber * chunkSize)

	const chunks = chunkStarts.map((start) => {
		const chunk = bytes.subarray(start, start + chunkSize)
		return String.fromCharCode(...chunk)
	})

	return btoa(chunks.join(''))
}

export const decodeBase64 = (text: string): Uint8Array => {
	const binaryText = atob(text)
	return Uint8Array.from(binaryText, (character) => character.charCodeAt(0))
}

export const decodeBase64Url = (text: string): string => {
	const base64Text = text.replaceAll('-', '+').replaceAll('_', '/')
	const bytes = decodeBase64(base64Text)
	return new TextDecoder().decode(bytes)
}
