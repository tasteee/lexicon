import * as decoding from 'lib0/decoding'
import * as encoding from 'lib0/encoding'

// Message types from the y-websocket protocol, which the
// app's y-websocket client speaks.
export const messageSync = 0
export const messageAwareness = 1
export const messageQueryAwareness = 3

export type AwarenessClockT = {
	clientId: number
	clock: number
}

// Reads which awareness clients an update speaks for, so
// they can be marked gone when that socket closes.
export const readAwarenessClocks = (update: Uint8Array): AwarenessClockT[] => {
	const decoder = decoding.createDecoder(update)
	const clientCount = decoding.readVarUint(decoder)
	const clocks: AwarenessClockT[] = []

	for (const _ of Array.from({ length: clientCount })) {
		const clientId = decoding.readVarUint(decoder)
		const clock = decoding.readVarUint(decoder)
		decoding.readVarString(decoder)
		clocks.push({ clientId, clock })
	}

	return clocks
}

// Builds an awareness message that marks clients as gone.
export const buildAwarenessRemoval = (clocks: AwarenessClockT[]): Uint8Array => {
	const updateEncoder = encoding.createEncoder()
	encoding.writeVarUint(updateEncoder, clocks.length)

	for (const entry of clocks) {
		encoding.writeVarUint(updateEncoder, entry.clientId)
		encoding.writeVarUint(updateEncoder, entry.clock + 1)
		encoding.writeVarString(updateEncoder, 'null')
	}

	const messageEncoder = encoding.createEncoder()
	encoding.writeVarUint(messageEncoder, messageAwareness)
	encoding.writeVarUint8Array(messageEncoder, encoding.toUint8Array(updateEncoder))
	return encoding.toUint8Array(messageEncoder)
}

export const buildUpdateMessage = (update: Uint8Array): Uint8Array => {
	const encoder = encoding.createEncoder()
	encoding.writeVarUint(encoder, messageSync)
	encoding.writeVarUint(encoder, 2)
	encoding.writeVarUint8Array(encoder, update)
	return encoding.toUint8Array(encoder)
}

export const buildQueryAwarenessMessage = (): Uint8Array => {
	const encoder = encoding.createEncoder()
	encoding.writeVarUint(encoder, messageQueryAwareness)
	return encoding.toUint8Array(encoder)
}
