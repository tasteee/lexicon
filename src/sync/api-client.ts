import { accountState } from './account-state.svelte'
import { apiUrl } from './sync-config'

export type ApiResultT<BodyT> = {
	isOk: boolean
	status: number
	body: BodyT
}

type ErrorBodyT = {
	error?: string
}

// Status 0 means the request never reached the API, which
// is how offline shows up.
const offlineResult = { isOk: false, status: 0, body: {} }

const sendRequest = async (method: string, path: string, body?: unknown): Promise<Response | null> => {
	const headers: Record<string, string> = { Authorization: `Bearer ${accountState.token}` }
	const hasBody = body !== undefined
	if (hasBody) headers['Content-Type'] = 'application/json'
	const requestBody = hasBody ? JSON.stringify(body) : undefined

	try {
		return await fetch(`${apiUrl}${path}`, { method, headers, body: requestBody })
	} catch {
		return null
	}
}

const readBody = async (response: Response): Promise<unknown> => {
	try {
		return await response.json()
	} catch {
		return {}
	}
}

type UnauthorizedHandlerT = () => void

const handlers: { onUnauthorized: UnauthorizedHandlerT } = { onUnauthorized: () => {} }

// The sync runner plugs in what happens when the session
// is no longer accepted.
export const setUnauthorizedHandler = (handler: UnauthorizedHandlerT) => {
	handlers.onUnauthorized = handler
}

export const callApi = async <BodyT>(method: string, path: string, body?: unknown): Promise<ApiResultT<BodyT>> => {
	const response = await sendRequest(method, path, body)
	if (!response) return offlineResult as ApiResultT<BodyT>

	const responseBody = await readBody(response)
	const isUnauthorized = response.status === 401
	if (isUnauthorized) handlers.onUnauthorized()
	return { isOk: response.ok, status: response.status, body: responseBody as BodyT }
}

export const readApiError = (result: ApiResultT<unknown>): string => {
	const isOffline = result.status === 0
	if (isOffline) return "You're offline. Try again once you're connected."
	const errorBody = result.body as ErrorBodyT
	return errorBody.error ?? 'Something went wrong. Try again.'
}
