<script lang="ts">
	import { toaster } from '@tasteee/zest'
	import { closeOverlays, getCurrentNote, notesState } from '../../notes/notes-state.svelte'
	import { getIsSignedIn, startSignIn } from '../../sync/account-state.svelte'
	import { callApi, readApiError } from '../../sync/api-client'
	import { registerNote } from '../../sync/sync-runner'
	import { getAppUrl, isSyncConfigured } from '../../sync/sync-config'
	import ShareMemberRow from './ShareMemberRow.svelte'
	import type { MemberT } from './share-types'
	import './share-drawer.css'

	type MembersBodyT = {
		ownerEmail: string
		members: MemberT[]
		linkToken: string
		role: string
	}

	type LinkBodyT = {
		linkToken: string
	}

	type ShareViewT = 'not-set-up' | 'signed-out' | 'loading' | 'ready' | 'failed'

	const share = $state({
		members: [] as MemberT[],
		ownerEmail: '',
		linkToken: '',
		inviteEmail: '',
		isLoading: false,
		isInviting: false,
		hasFailed: false
	})

	const currentNote = $derived(getCurrentNote())
	const noteId = $derived(currentNote?.id ?? '')
	const isOpen = $derived(notesState.overlay === 'share')
	const isSignedIn = $derived(getIsSignedIn())
	const isOwner = $derived((currentNote?.role ?? 'owner') === 'owner')
	const hasLink = $derived(share.linkToken !== '')
	const shareLink = $derived(`${getAppUrl()}#join=${noteId}.${share.linkToken}`)
	const canInvite = $derived(share.inviteEmail.trim() !== '' && !share.isInviting)
	const drawerDescription = $derived(isOwner ? 'People you add can edit this note with you, live.' : 'You can edit this note with these people.')

	const getShareView = (): ShareViewT => {
		if (!isSyncConfigured) return 'not-set-up'
		if (!isSignedIn) return 'signed-out'
		if (share.hasFailed) return 'failed'
		if (share.isLoading) return 'loading'
		return 'ready'
	}

	const shareView = $derived(getShareView())

	// The note's own copy of who's on it feeds the list and
	// the line under the title.
	const copyMembersToNote = () => {
		const note = getCurrentNote()
		if (!note) return
		note.members = share.members.map((member) => ({ email: member.email, name: member.name }))
	}

	const applyMembers = (body: MembersBodyT) => {
		share.members = body.members
		share.ownerEmail = body.ownerEmail
		share.linkToken = body.linkToken
		copyMembersToNote()
	}

	// A note made before signing in goes to the server the
	// first time it's shared.
	const ensureNoteOnServer = async (): Promise<boolean> => {
		const note = getCurrentNote()
		if (!note) return false
		if (note.isOnServer) return true
		return registerNote(note)
	}

	const loadMembers = async (targetNoteId: string) => {
		share.isLoading = true
		share.hasFailed = false
		const isOnServer = await ensureNoteOnServer()
		const result = isOnServer ? await callApi<MembersBodyT>('GET', `/notes/${targetNoteId}/members`) : null
		share.isLoading = false
		const isLoaded = result !== null && result.isOk
		share.hasFailed = !isLoaded
		if (isLoaded) applyMembers(result.body)
	}

	$effect(() => {
		const shouldLoad = isOpen && isSignedIn && isSyncConfigured && noteId !== ''
		if (shouldLoad) void loadMembers(noteId)
	})

	const handleInviteInput = (event: CustomEvent<{ value: string }>) => {
		share.inviteEmail = event.detail.value
	}

	const inviteMember = async () => {
		share.isInviting = true
		const email = share.inviteEmail.trim()
		const result = await callApi<{ member: MemberT }>('POST', `/notes/${noteId}/members`, { email })
		share.isInviting = false

		if (!result.isOk) {
			toaster.show(readApiError(result))
			return
		}

		share.inviteEmail = ''
		share.members = [...share.members.filter((member) => member.email !== result.body.member.email), result.body.member]
		copyMembersToNote()
		toaster.show('Shared. It shows up when they sign in with that Google account.')
	}

	const handleInviteKeyDown = (event: KeyboardEvent) => {
		const isEnter = event.key === 'Enter'
		if (isEnter && canInvite) void inviteMember()
	}

	const removeMember = async (email: string) => {
		const encodedEmail = encodeURIComponent(email)
		const result = await callApi('DELETE', `/notes/${noteId}/members/${encodedEmail}`)

		if (!result.isOk) {
			toaster.show(readApiError(result))
			return
		}

		share.members = share.members.filter((member) => member.email !== email)
		copyMembersToNote()
	}

	const handleLinkChange = async (event: CustomEvent<{ checked: boolean }>) => {
		const method = event.detail.checked ? 'POST' : 'DELETE'
		const result = await callApi<LinkBodyT>(method, `/notes/${noteId}/link`)

		if (!result.isOk) {
			toaster.show(readApiError(result))
			return
		}

		share.linkToken = result.body.linkToken
	}

	const retryLoad = () => {
		void loadMembers(noteId)
	}

	const handleClose = () => {
		const isStillShare = notesState.overlay === 'share'
		if (isStillShare) closeOverlays()
	}
</script>

<z-drawer heading="Share" description={drawerDescription} isOpen={isOpen} onclose={handleClose}>
	<div class="share-drawer">
		{#if shareView === 'not-set-up'}
			<z-text color="muted">Sharing needs the sync server, which isn't set up for this copy of the app yet.</z-text>
		{/if}

		{#if shareView === 'signed-out'}
			<z-text color="muted">Sign in to share notes and edit them together.</z-text>
			<z-button size="lg" is-full-width onclick={startSignIn}>
				<z-icon slot="start" name="google-logo"></z-icon>
				Continue with Google
			</z-button>
		{/if}

		{#if shareView === 'loading'}
			<div class="share-drawer-status">
				<z-spinner size="sm"></z-spinner>
				<z-text color="muted">Getting the note ready to share</z-text>
			</div>
		{/if}

		{#if shareView === 'failed'}
			<z-text color="muted">This note couldn't reach the server. Check your connection.</z-text>
			<z-button kind="soft" is-full-width onclick={retryLoad}>Try again</z-button>
		{/if}

		{#if shareView === 'ready'}
			{#if isOwner}
				<div class="share-drawer-invite">
					<z-input
						type="email"
						aria-label="Email to share with"
						placeholder="Their Google email"
						value={share.inviteEmail}
						oninput={handleInviteInput}
						onkeydown={handleInviteKeyDown}
					>
						<z-icon slot="start" name="user-plus"></z-icon>
					</z-input>
					<z-button isDisabled={!canInvite} onclick={inviteMember}>Add</z-button>
				</div>
			{/if}

			<z-list label="People">
				{#each share.members as member (member.email)}
					<z-list-row>
						<ShareMemberRow {member} canRemove={isOwner} onRemove={removeMember} />
					</z-list-row>
				{/each}
			</z-list>

			{#if isOwner}
				<div class="share-drawer-link">
					<z-switch isChecked={hasLink} onchange={handleLinkChange}>Anyone with the link can edit</z-switch>
					{#if hasLink}
						<z-copy-field aria-label="Share link" value={shareLink}></z-copy-field>
						<z-text size="sm" color="muted">They sign in with Google, then the note joins their list.</z-text>
					{/if}
				</div>
			{/if}
		{/if}
	</div>
</z-drawer>
