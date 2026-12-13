import { createRandomToken, decodeBase64Url } from './base64'
import type { EnvT, UserT } from './env'
import { checkIsAllowedOrigin, respondWithError } from './http'
import { signToken, verifyToken } from './session-token'

const googleAuthUrl = 'https://accounts.google.com/o/oauth2/v2/auth'
const googleTokenUrl = 'https://oauth2.googleapis.com/token'
const googleIssuers = ['https://accounts.google.com', 'accounts.google.com']
const nonceCookieName = 'lexicon_sign_in'
const signInWindowMs = 10 * 60 * 1000
const sessionLengthMs = 30 * 24 * 60 * 60 * 1000

export type SessionPayloadT = UserT & {
	expiresAt: number
}

type SignInStatePayloadT = {
	returnUrl: string
	nonce: string
	expiresAt: number
}

type GoogleTokenResponseT = {
	id_token?: string
}

type GoogleIdClaimsT = {
	iss: string
	aud: string
	email?: string
	email_verified?: boolean
	name?: string
	picture?: string
}

const getCallbackUrl = (request: Request): string => {
	const requestUrl = new URL(request.url)
	return `${requestUrl.origin}/auth/google/callback`
}

const parseUrlSafely = (text: string): URL | null => {
	try {
		return new URL(text)
	} catch {
		return null
	}
}

const checkIsAllowedReturnUrl = (env: EnvT, returnUrl: string): boolean => {
	const parsedUrl = parseUrlSafely(returnUrl)
	if (!parsedUrl) return false
	return checkIsAllowedOrigin(env, parsedUrl.origin)
}

// Step 1: the app sends the browser here, and it goes on to
// Google's account picker. A nonce cookie ties the callback
// to this browser.
export const startGoogleSignIn = async (env: EnvT, request: Request): Promise<Response> => {
	const requestUrl = new URL(request.url)
	const returnUrl = requestUrl.searchParams.get('return') ?? ''
	const isReturnAllowed = checkIsAllowedReturnUrl(env, returnUrl)
	if (!isReturnAllowed) return respondWithError(400, 'That return address is not allowed.')

	const hasClientId = env.GOOGLE_CLIENT_ID !== ''
	if (!hasClientId) return respondWithError(500, 'Google sign-in is not set up yet.')

	const nonce = createRandomToken(16)
	const expiresAt = Date.now() + signInWindowMs
	const state = await signToken<SignInStatePayloadT>({ returnUrl, nonce, expiresAt }, env.SESSION_SECRET)

	const googleUrl = new URL(googleAuthUrl)
	googleUrl.searchParams.set('client_id', env.GOOGLE_CLIENT_ID)
	googleUrl.searchParams.set('redirect_uri', getCallbackUrl(request))
	googleUrl.searchParams.set('response_type', 'code')
	googleUrl.searchParams.set('scope', 'openid email profile')
	googleUrl.searchParams.set('state', state)
	googleUrl.searchParams.set('prompt', 'select_account')

	const nonceCookie = `${nonceCookieName}=${nonce}; Path=/auth; Max-Age=600; HttpOnly; Secure; SameSite=Lax`
	const headers = { Location: googleUrl.toString(), 'Set-Cookie': nonceCookie }
	return new Response(null, { status: 302, headers })
}

const readCookie = (request: Request, cookieName: string): string => {
	const cookieHeader = request.headers.get('Cookie') ?? ''
	const cookies = cookieHeader.split(';').map((cookie) => cookie.trim())
	const prefix = `${cookieName}=`
	const matchingCookie = cookies.find((cookie) => cookie.startsWith(prefix))
	if (!matchingCookie) return ''
	return matchingCookie.slice(prefix.length)
}

const exchangeCodeForIdToken = async (env: EnvT, request: Request, code: string): Promise<string> => {
	const formBody = new URLSearchParams({
		code,
		client_id: env.GOOGLE_CLIENT_ID,
		client_secret: env.GOOGLE_CLIENT_SECRET,
		redirect_uri: getCallbackUrl(request),
		grant_type: 'authorization_code'
	})

	const tokenResponse = await fetch(googleTokenUrl, { method: 'POST', body: formBody })
	if (!tokenResponse.ok) return ''
	const tokenBody = (await tokenResponse.json()) as GoogleTokenResponseT
	return tokenBody.id_token ?? ''
}

// The ID token came straight from Google's token endpoint
// over TLS, so its claims can be read without checking the
// signature (OpenID Connect Core 3.1.3.7).
const readIdClaims = (idToken: string): GoogleIdClaimsT | null => {
	const payloadPart = idToken.split('.')[1]
	if (!payloadPart) return null
	const payloadText = new TextDecoder().decode(decodeBase64Url(payloadPart))
	return JSON.parse(payloadText) as GoogleIdClaimsT
}

const buildUserFromClaims = (env: EnvT, claims: GoogleIdClaimsT): UserT | null => {
	const isFromGoogle = googleIssuers.includes(claims.iss)
	const isForThisApp = claims.aud === env.GOOGLE_CLIENT_ID
	const isEmailVerified = claims.email_verified === true
	const hasEmail = Boolean(claims.email)
	const isTrusted = isFromGoogle && isForThisApp && isEmailVerified && hasEmail
	if (!isTrusted) return null

	const email = (claims.email as string).toLowerCase()
	const name = claims.name ?? email
	const picture = claims.picture ?? ''
	return { email, name, picture }
}

const buildReturnRedirect = (returnUrl: string, fragment: string): Response => {
	const redirectUrl = new URL(returnUrl)
	redirectUrl.hash = fragment
	const clearCookie = `${nonceCookieName}=; Path=/auth; Max-Age=0; HttpOnly; Secure; SameSite=Lax`
	const headers = { Location: redirectUrl.toString(), 'Set-Cookie': clearCookie }
	return new Response(null, { status: 302, headers })
}

type CallbackResultT = {
	user: UserT
	returnUrl: string
}

const readCallback = async (env: EnvT, request: Request): Promise<CallbackResultT | string> => {
	const requestUrl = new URL(request.url)
	const code = requestUrl.searchParams.get('code') ?? ''
	const stateToken = requestUrl.searchParams.get('state') ?? ''
	const state = await verifyToken<SignInStatePayloadT>(stateToken, env.SESSION_SECRET)
	if (!state) return 'Sign-in took too long. Try again.'

	const cookieNonce = readCookie(request, nonceCookieName)
	const isSameBrowser = cookieNonce !== '' && cookieNonce === state.nonce
	if (!isSameBrowser) return 'Sign-in started in another browser. Try again.'

	const hasCode = code !== ''
	if (!hasCode) return 'Google sign-in was cancelled.'

	const idToken = await exchangeCodeForIdToken(env, request, code)
	const claims = idToken === '' ? null : readIdClaims(idToken)
	const user = claims ? buildUserFromClaims(env, claims) : null
	if (!user) return 'Google did not confirm that account.'
	return { user, returnUrl: state.returnUrl }
}

type SaveProfileT = (user: UserT) => Promise<void>

// Step 2: Google sends the browser back here with a code.
// The browser goes back to the app with a session token in
// the address fragment, which never reaches a server.
export const finishGoogleSignIn = async (env: EnvT, request: Request, saveProfile: SaveProfileT): Promise<Response> => {
	const result = await readCallback(env, request)
	const isFailure = typeof result === 'string'
	if (isFailure) return respondWithError(400, result)

	await saveProfile(result.user)
	const expiresAt = Date.now() + sessionLengthMs
	const sessionPayload: SessionPayloadT = { ...result.user, expiresAt }
	const sessionToken = await signToken(sessionPayload, env.SESSION_SECRET)
	return buildReturnRedirect(result.returnUrl, `session=${sessionToken}`)
}

// Reads the bearer token from the header, or from the
// "token" query field for WebSockets, which can't send
// headers from a browser.
export const readSession = async (env: EnvT, request: Request): Promise<SessionPayloadT | null> => {
	const authorization = request.headers.get('Authorization') ?? ''
	const headerToken = authorization.replace(/^Bearer\s+/i, '')
	const queryToken = new URL(request.url).searchParams.get('token') ?? ''
	const token = headerToken !== '' ? headerToken : queryToken
	const hasToken = token !== ''
	if (!hasToken) return null
	return verifyToken<SessionPayloadT>(token, env.SESSION_SECRET)
}
