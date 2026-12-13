import { decodeBase64Url, encodeBase64Url } from './base64'

// A token is base64url(JSON payload) + "." + base64url(HMAC).
// It carries its own expiry, so the API keeps no sessions.

const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder()

const importSigningKey = async (secret: string): Promise<CryptoKey> => {
	const secretBytes = textEncoder.encode(secret)
	const algorithm = { name: 'HMAC', hash: 'SHA-256' }
	return crypto.subtle.importKey('raw', secretBytes, algorithm, false, ['sign', 'verify'])
}

type ExpiringPayloadT = {
	expiresAt: number
}

export const signToken = async <PayloadT extends ExpiringPayloadT>(payload: PayloadT, secret: string): Promise<string> => {
	const payloadText = JSON.stringify(payload)
	const payloadPart = encodeBase64Url(textEncoder.encode(payloadText))
	const signingKey = await importSigningKey(secret)
	const signature = await crypto.subtle.sign('HMAC', signingKey, textEncoder.encode(payloadPart))
	const signaturePart = encodeBase64Url(new Uint8Array(signature))
	return `${payloadPart}.${signaturePart}`
}

const parsePayload = <PayloadT>(payloadPart: string): PayloadT | null => {
	try {
		const payloadText = textDecoder.decode(decodeBase64Url(payloadPart))
		return JSON.parse(payloadText) as PayloadT
	} catch {
		return null
	}
}

// Returns the payload, or null when the token is forged,
// broken or expired.
export const verifyToken = async <PayloadT extends ExpiringPayloadT>(token: string, secret: string): Promise<PayloadT | null> => {
	const parts = token.split('.')
	const hasTwoParts = parts.length === 2
	if (!hasTwoParts) return null

	const payloadPart = parts[0] as string
	const signaturePart = parts[1] as string
	const signingKey = await importSigningKey(secret)
	const signatureBytes = decodeBase64UrlSafely(signaturePart)
	if (!signatureBytes) return null

	const isSignatureValid = await crypto.subtle.verify('HMAC', signingKey, signatureBytes, textEncoder.encode(payloadPart))
	if (!isSignatureValid) return null

	const payload = parsePayload<PayloadT>(payloadPart)
	if (!payload) return null

	const isExpired = payload.expiresAt < Date.now()
	if (isExpired) return null
	return payload
}

const decodeBase64UrlSafely = (text: string): Uint8Array | null => {
	try {
		return decodeBase64Url(text)
	} catch {
		return null
	}
}
