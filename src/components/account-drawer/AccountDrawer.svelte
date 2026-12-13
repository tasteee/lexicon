<script lang="ts">
	import { closeOverlays, notesState } from '../../notes/notes-state.svelte'
	import { accountState, checkHasPendingJoin, startSignIn } from '../../sync/account-state.svelte'
	import type { SyncStatusT } from '../../sync/account-state.svelte'
	import { runFullSync, signOut } from '../../sync/sync-runner'
	import './account-drawer.css'

	const syncLabels: Record<SyncStatusT, string> = {
		idle: 'Not synced yet',
		syncing: 'Syncing',
		synced: 'All notes synced',
		offline: "Couldn't reach the server. Changes stay on this device until it's back."
	}

	const isOpen = $derived(notesState.overlay === 'account')
	const user = $derived(accountState.user)
	const isSignedIn = $derived(user !== null)
	const userName = $derived(user?.name ?? '')
	const userEmail = $derived(user?.email ?? '')
	const userPicture = $derived(user?.picture ?? '')
	const syncLabel = $derived(syncLabels[accountState.syncStatus])
	const isSyncing = $derived(accountState.syncStatus === 'syncing')
	const hasPendingJoin = $derived(isOpen && checkHasPendingJoin())
	const signedOutText = $derived(hasPendingJoin ? 'Sign in to open the note that was shared with you.' : 'Sign in to keep your notes on every device and edit them with other people.')

	const syncNow = () => {
		void runFullSync()
	}

	const handleSignOut = async () => {
		closeOverlays()
		await signOut()
	}

	const handleClose = () => {
		const isStillAccount = notesState.overlay === 'account'
		if (isStillAccount) closeOverlays()
	}
</script>

<z-drawer heading="Account" isOpen={isOpen} onclose={handleClose}>
	<div class="account-drawer">
		{#if isSignedIn}
			<div class="account-drawer-profile">
				<z-avatar size="lg" name={userName} src={userPicture}></z-avatar>
				<div class="account-drawer-name">
					<z-text weight={600}>{userName}</z-text>
					<z-text size="sm" color="muted">{userEmail}</z-text>
				</div>
			</div>

			<div class="account-drawer-status">
				{#if isSyncing}
					<z-spinner size="sm"></z-spinner>
				{/if}
				<z-text size="sm" color="muted">{syncLabel}</z-text>
			</div>

			<z-button kind="soft" is-full-width onclick={syncNow}>
				<z-icon slot="start" name="arrows-clockwise"></z-icon>
				Sync now
			</z-button>
			<z-button kind="soft" is-full-width onclick={handleSignOut}>
				<z-icon slot="start" name="sign-out"></z-icon>
				Sign out
			</z-button>
			<z-text size="sm" color="muted">Signing out removes synced notes from this device. They stay safe on your account.</z-text>
		{/if}

		{#if !isSignedIn}
			<z-text color="muted">{signedOutText}</z-text>
			<z-button size="lg" is-full-width onclick={startSignIn}>
				<z-icon slot="start" name="google-logo"></z-icon>
				Continue with Google
			</z-button>
		{/if}
	</div>
</z-drawer>
