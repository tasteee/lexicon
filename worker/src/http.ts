import type { EnvT } from './env'

export const getAllowedOrigins = (env: EnvT): string[] => {
	const origins = env.ALLOWED_ORIGINS.split(',')
	return origins.map((origin) => origin.trim()).filter((origin) => origin !== '')
}

export const checkIsAllowedOrigin = (env: EnvT, origin: string): boolean => {
	return getAllowedOrigins(env).includes(origin)
}

const buildCorsHeaders = (env: EnvT, request: Request): Record<string, string> => {
	const origin = request.headers.get('Origin') ?? ''
	const isAllowed = checkIsAllowedOrigin(env, origin)
	if (!isAllowed) return {}

	return {
		'Access-Control-Allow-Origin': origin,
		'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
		'Access-Control-Allow-Headers': 'Authorization, Content-Type',
		'Access-Control-Max-Age': '86400',
		Vary: 'Origin'
	}
}

export const respondToPreflight = (env: EnvT, request: Request): Response => {
	const headers = buildCorsHeaders(env, request)
	return new Response(null, { status: 204, headers })
}

// Copies the response so CORS headers can be added to it.
export const withCors = (env: EnvT, request: Request, response: Response): Response => {
	const isWebSocket = response.status === 101
	if (isWebSocket) return response
	const corsHeaders = buildCorsHeaders(env, request)
	const headers = new Headers(response.headers)

	for (const [name, value] of Object.entries(corsHeaders)) {
		headers.set(name, value)
	}

	return new Response(response.body, { status: response.status, headers })
}

export const respondWithJson = (body: unknown, status = 200): Response => {
	const headers = { 'Content-Type': 'application/json' }
	return new Response(JSON.stringify(body), { status, headers })
}

export const respondWithError = (status: number, message: string): Response => {
	return respondWithJson({ error: message }, status)
}

export const readJsonBody = async <BodyT>(request: Request): Promise<BodyT | null> => {
	try {
		return (await request.json()) as BodyT
	} catch {
		return null
	}
}
