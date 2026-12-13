import { decodeBase64Url } from './base64'
import { apiUrl, getAppUrl, isSyncConfigured } from './sync-config'

const sessionStorageKey = 'lexicon.session'
const pendingJoinKey = 'lexicon.pendingJoin'

export type AccountUserT = {
	email: string
	name: string
	picture: string
}

type SessionPayloadT = AccountUserT & {
	expiresAt: number
}

export type SyncStatusT = 'idle' | 'syncing' | 'synced' | 'offline'

type AccountStateT = {
	user: AccountUserT | null
	token: string
	syncStatus: SyncStatusT
	lastSyncedAt: number
}

export type PendingJoinT = {
	noteId: string
	linkToken: string
}

export const accountState = $state<AccountStateT>({
	user: null,
	token: '',
	syncStatus: 'idle',
	lastSyncedAt: 0
})

// The app reads the token's payload only to show who is
// signed in and when it runs out. The API checks the
// signature on every request.
const readSessionPayload = (token: string): SessionPayloadT | null => {
	const payloadPart = token.split('.')[0] ?? ''

	try {
		return JSON.parse(decodeBase64Url(payloadPart)) as SessionPayloadT
	} catch {
		return null
	}
}

const applyToken = (token: string): boolean => {
	const payload = readSessionPayload(token)
	if (!payload) return false
	const isExpired = payload.expiresAt < Date.now()
	if (isExpired) return false

	accountState.token = token
	accountState.user = { email: payload.email, name: payload.name, picture: payload.picture }
	localStorage.setItem(sessionStorageKey, token)
	return true
}

export const getIsSignedIn = (): boolean => {
	return accountState.user !== null
}

const clearAddressFragment = () => {
	const cleanUrl = `${window.location.pathname}${window.location.search}`
	history.replaceState(null, '', cleanUrl)
}

const readFragmentValue = (fragmentKey: string): string => {
	const fragment = window.location.hash.replace(/^#/, '')
	const fragmentFields = new URLSearchParams(fragment)
	return fragmentFields.get(fragmentKey) ?? ''
}

const readJoinFromFragment = (): PendingJoinT | null => {
	const joinValue = readFragmentValue('join')
	const separatorIndex = joinValue.indexOf('.')
	const hasSeparator = separatorIndex > 0
	if (!hasSeparator) return null
	const noteId = joinValue.slice(0, separatorIndex)
	const linkToken = joinValue.slice(separatorIndex + 1)
	return { noteId, linkToken }
}

// Runs once at startup. Picks up a session that Google
// sign-in just returned, a saved session, and a share link
// that was opened.
export const loadAccount = () => {
	if (!isSyncConfigured) return
	const returnedToken = readFragmentValue('session')
	const joinFromLink = readJoinFromFragment()
	const hasFragment = window.location.hash !== ''
	if (joinFromLink) sessionStorage.setItem(pendingJoinKey, JSON.stringify(joinFromLink))
	if (hasFragment) clearAddressFragment()

	const hasReturnedToken = returnedToken !== ''
	const savedToken = localStorage.getItem(sessionStorageKey) ?? ''
	const token = hasReturnedToken ? returnedToken : savedToken
	const hasToken = token !== ''
	if (!hasToken) return
	const isApplied = applyToken(token)
	if (!isApplied) localStorage.removeItem(sessionStorageKey)
}

export const takePendingJoin = (): PendingJoinT | null => {
	const savedJoin = sessionStorage.getItem(pendingJoinKey)
	if (!savedJoin) return null
	sessionStorage.removeItem(pendingJoinKey)
	return JSON.parse(savedJoin) as PendingJoinT
}

export const checkHasPendingJoin = (): boolean => {
	return sessionStorage.getItem(pendingJoinKey) !== null
}

export const startSignIn = () => {
	const returnUrl = encodeURIComponent(getAppUrl())
	window.location.href = `${apiUrl}/auth/google?return=${returnUrl}`
}

export const clearAccount = () => {
	accountState.user = null
	accountState.token = ''
	accountState.syncStatus = 'idle'
	accountState.lastSyncedAt = 0
	localStorage.removeItem(sessionStorageKey)
}

export const setSyncStatus = (syncStatus: SyncStatusT) => {
	accountState.syncStatus = syncStatus
	const isSynced = syncStatus === 'synced'
	if (isSynced) accountState.lastSyncedAt = Date.now()
}
