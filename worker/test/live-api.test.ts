// End-to-end check against a running `wrangler dev`.
// Run `bun run dev` in one terminal, then `bun test`.
// Sessions are minted with the secret in .dev.vars.
import { describe, expect, test } from 'bun:test'
import { WebsocketProvider } from 'y-websocket'
import * as Y from 'yjs'
import { decodeBase64, encodeBase64 } from '../src/base64'
import { signToken } from '../src/session-token'

const apiUrl = process.env.LEXICON_API_URL ?? 'http://localhost:8787'
const liveUrl = apiUrl.replace(/^http/, 'ws') + '/live'
const sessionSecret = 'local-session-secret-for-testing-only'
const appOrigin = 'http://localhost:5173'

type TestUserT = { email: string; name: string; token: string }

const createTestUser = async (label: string): Promise<TestUserT> => {
	const email = `${label}-${crypto.randomUUID().slice(0, 8)}@example.com`
	const expiresAt = Date.now() + 60_000
	const token = await signToken({ email, name: label, picture: '', expiresAt }, sessionSecret)
	return { email, name: label, token }
}

const callApi = async (user: TestUserT, method: string, path: string, body?: unknown) => {
	const headers: Record<string, string> = { Authorization: `Bearer ${user.token}`, Origin: appOrigin }
	const hasBody = body !== undefined
	if (hasBody) headers['Content-Type'] = 'application/json'
	const response = await fetch(`${apiUrl}${path}`, { method, headers, body: hasBody ? JSON.stringify(body) : undefined })
	const json = (await response.json()) as Record<string, unknown>
	return { status: response.status, json, headers: response.headers }
}

const waitFor = async (check: () => boolean, timeoutMs = 5000) => {
	const startedAt = Date.now()
	const isTimedOut = () => Date.now() - startedAt > timeoutMs

	for (const _ of Array.from({ length: 500 })) {
		if (check()) return
		if (isTimedOut()) throw new Error('Timed out waiting')
		await Bun.sleep(20)
	}
}

const openLiveDoc = (user: TestUserT, noteId: string) => {
	const doc = new Y.Doc()
	const provider = new WebsocketProvider(liveUrl, noteId, doc, { params: { token: user.token } })
	return { doc, provider }
}

describe('lexicon api', () => {
	test('rejects requests without a session', async () => {
		const response = await fetch(`${apiUrl}/notes`)
		expect(response.status).toBe(401)
	})

	test('owner creates, shares, syncs live, and removes access', async () => {
		const owner = await createTestUser('owner')
		const friend = await createTestUser('friend')
		const noteId = crypto.randomUUID()

		const created = await callApi(owner, 'POST', `/notes/${noteId}`)
		expect(created.status).toBe(200)
		expect(created.headers.get('Access-Control-Allow-Origin')).toBe(appOrigin)

		const stolen = await callApi(friend, 'POST', `/notes/${noteId}`)
		expect(stolen.status).toBe(409)

		// The owner's offline edits arrive over HTTP sync.
		const ownerDoc = new Y.Doc()
		ownerDoc.getText('body').insert(0, '<p>hello</p>')
		const stateVector = encodeBase64(Y.encodeStateVector(new Y.Doc()))
		const update = encodeBase64(Y.encodeStateAsUpdate(ownerDoc))
		const synced = await callApi(owner, 'POST', `/notes/${noteId}/sync`, { stateVector, update })
		expect(synced.status).toBe(200)

		const blocked = await callApi(friend, 'POST', `/notes/${noteId}/sync`, { stateVector, update })
		expect(blocked.status).toBe(403)

		const invited = await callApi(owner, 'POST', `/notes/${noteId}/members`, { email: friend.email })
		expect(invited.status).toBe(200)

		const friendList = await callApi(friend, 'GET', '/notes')
		const friendNotes = friendList.json.notes as { id: string; role: string }[]
		expect(friendNotes.some((note) => note.id === noteId && note.role === 'editor')).toBe(true)

		const friendPull = await callApi(friend, 'POST', `/notes/${noteId}/sync`, {
			stateVector,
			update: encodeBase64(Y.encodeStateAsUpdate(new Y.Doc()))
		})
		const pulledDoc = new Y.Doc()
		Y.applyUpdate(pulledDoc, decodeBase64(friendPull.json.update as string))
		expect(pulledDoc.getText('body').toString()).toBe('<p>hello</p>')

		const ownerLive = openLiveDoc(owner, noteId)
		const friendLive = openLiveDoc(friend, noteId)
		await waitFor(() => ownerLive.provider.synced && friendLive.provider.synced)
		expect(friendLive.doc.getText('body').toString()).toBe('<p>hello</p>')

		ownerLive.doc.getText('body').insert(0, '<h2>Title</h2>')
		await waitFor(() => friendLive.doc.getText('body').toString().startsWith('<h2>Title</h2>'))
		friendLive.doc.getText('body').insert(friendLive.doc.getText('body').length, '<p>from friend</p>')
		await waitFor(() => ownerLive.doc.getText('body').toString().endsWith('<p>from friend</p>'))

		// Presence reaches the other side.
		friendLive.provider.awareness.setLocalStateField('user', { name: 'friend' })
		await waitFor(() => [...ownerLive.provider.awareness.getStates().values()].some((state) => state.user?.name === 'friend'))

		const members = await callApi(owner, 'GET', `/notes/${noteId}/members`)
		expect((members.json.members as unknown[]).length).toBe(2)

		const removed = await callApi(owner, 'DELETE', `/notes/${noteId}/members/${encodeURIComponent(friend.email)}`)
		expect(removed.status).toBe(200)
		await waitFor(() => !friendLive.provider.wsconnected)
		friendLive.provider.destroy()

		const afterRemoval = await callApi(friend, 'GET', '/notes')
		expect((afterRemoval.json.notes as unknown[]).length).toBe(0)
		ownerLive.provider.destroy()
	}, 20_000)

	test('share link adds the person who opens it, until it is turned off', async () => {
		const owner = await createTestUser('owner')
		const guest = await createTestUser('guest')
		const noteId = crypto.randomUUID()
		await callApi(owner, 'POST', `/notes/${noteId}`)

		const link = await callApi(owner, 'POST', `/notes/${noteId}/link`)
		const linkToken = link.json.linkToken as string
		expect(linkToken.length).toBeGreaterThan(10)

		const wrongJoin = await callApi(guest, 'POST', `/notes/${noteId}/join`, { linkToken: 'nope' })
		expect(wrongJoin.status).toBe(403)

		const joined = await callApi(guest, 'POST', `/notes/${noteId}/join`, { linkToken })
		expect(joined.status).toBe(200)

		const guestMembers = await callApi(guest, 'GET', `/notes/${noteId}/members`)
		expect(guestMembers.json.linkToken).toBe('')

		await callApi(owner, 'DELETE', `/notes/${noteId}/link`)
		const lateGuest = await createTestUser('late')
		const lateJoin = await callApi(lateGuest, 'POST', `/notes/${noteId}/join`, { linkToken })
		expect(lateJoin.status).toBe(403)

		const left = await callApi(guest, 'DELETE', `/notes/${noteId}`)
		expect(left.json.left).toBe(true)

		const deleted = await callApi(owner, 'DELETE', `/notes/${noteId}`)
		expect(deleted.json.deleted).toBe(true)
		const ownerList = await callApi(owner, 'GET', '/notes')
		expect((ownerList.json.notes as unknown[]).length).toBe(0)
	})

	test('sign-in start only returns to allowed sites', async () => {
		const goodStart = await fetch(`${apiUrl}/auth/google?return=${encodeURIComponent(`${appOrigin}/`)}`, { redirect: 'manual' })
		expect(goodStart.status).toBe(302)
		expect(goodStart.headers.get('Location') ?? '').toContain('accounts.google.com')

		const badStart = await fetch(`${apiUrl}/auth/google?return=${encodeURIComponent('https://evil.example/')}`, { redirect: 'manual' })
		expect(badStart.status).toBe(400)
	})
	test('files go up in pieces and come back whole, for members only', async () => {
		const owner = await createTestUser('owner')
		const stranger = await createTestUser('stranger')
		const noteId = crypto.randomUUID()
		await callApi(owner, 'POST', `/notes/${noteId}`)

		const chunkBytes = 1024 * 1024
		const size = chunkBytes + 1500
		const bytes = new Uint8Array(size).map((_, index) => index % 251)
		const mediaPath = `/notes/${noteId}/media/test-media-0001`
		const info = { kind: 'image', type: 'image/png', name: 'photo.png', size }

		const started = await callApi(owner, 'POST', mediaPath, info)
		expect(started.status).toBe(200)
		expect((started.json.media as { chunkCount: number }).chunkCount).toBe(2)

		const blocked = await callApi(stranger, 'POST', mediaPath, info)
		expect(blocked.status).toBe(403)

		const tooBig = await callApi(owner, 'POST', `/notes/${noteId}/media/test-media-0002`, { ...info, size: 60 * chunkBytes })
		expect(tooBig.status).toBe(400)

		const sendPiece = async (index: number, piece: Uint8Array) => {
			const headers = { Authorization: `Bearer ${owner.token}`, Origin: appOrigin, 'Content-Type': 'application/octet-stream' }
			return fetch(`${apiUrl}${mediaPath}/${index}`, { method: 'POST', headers, body: piece })
		}

		const wrongSize = await sendPiece(1, bytes.slice(chunkBytes, chunkBytes + 10))
		expect(wrongSize.status).toBe(400)
		expect((await sendPiece(0, bytes.slice(0, chunkBytes))).status).toBe(200)

		// Starting again resumes from the pieces that arrived.
		const resumed = await callApi(owner, 'POST', mediaPath, info)
		expect((resumed.json.media as { receivedChunks: number[] }).receivedChunks).toEqual([0])
		expect((await sendPiece(1, bytes.slice(chunkBytes))).status).toBe(200)

		const finished = await callApi(owner, 'GET', mediaPath)
		expect((finished.json.media as { isComplete: boolean }).isComplete).toBe(true)

		const readPiece = async (index: number) => {
			const headers = { Authorization: `Bearer ${owner.token}`, Origin: appOrigin }
			const response = await fetch(`${apiUrl}${mediaPath}/${index}`, { headers })
			return new Uint8Array(await response.arrayBuffer())
		}

		const firstPiece = await readPiece(0)
		const secondPiece = await readPiece(1)
		const joined = new Uint8Array([...firstPiece, ...secondPiece])
		expect(joined.length).toBe(size)
		expect(joined.every((value, index) => value === bytes[index])).toBe(true)
	})
})
