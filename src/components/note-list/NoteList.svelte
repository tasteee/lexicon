<script lang="ts">
	import { toggleTheme } from '@tasteee/zest'
	import AccountDrawer from '../account-drawer/AccountDrawer.svelte'
	import NoteSection from '../note-section/NoteSection.svelte'
	import { startNewNote } from '../../notes/note-actions'
	import {
		getOtherNotes,
		getPinnedNotes,
		getTags,
		getHasAnyNotes,
		getVisibleNotes,
		notesState,
		openOverlay,
		selectTag,
		setSearchText
	} from '../../notes/notes-state.svelte'
	import { accountState } from '../../sync/account-state.svelte'
	import { isSyncConfigured } from '../../sync/sync-config'
	import './note-list.css'

	const tags = $derived(getTags())
	const pinnedNotes = $derived(getPinnedNotes())
	const otherNotes = $derived(getOtherNotes())
	const hasVisibleNotes = $derived(getVisibleNotes().length > 0)
	const hasAnyNotes = $derived(getHasAnyNotes())
	const isFirstNoteMissing = $derived(!hasAnyNotes)
	const isFilteredEmpty = $derived(hasAnyNotes && !hasVisibleNotes)
	const selectedTags = $derived([notesState.selectedTag])

	const handleSearchInput = (event: CustomEvent<{ value: string }>) => {
		setSearchText(event.detail.value)
	}

	const handleTagChange = (event: CustomEvent<{ value: string[] }>) => {
		selectTag(event.detail.value[0])
	}

	const user = $derived(accountState.user)
	const isSignedIn = $derived(user !== null)
	const userName = $derived(user?.name ?? '')
	const userPicture = $derived(user?.picture ?? '')
	const accountLabel = $derived(isSignedIn ? `Account, signed in as ${userName}` : 'Sign in')

	const openAccount = () => {
		openOverlay('account')
	}

	const handleNewNote = () => {
		void startNewNote()
	}
</script>

<section class="note-list">
	<div class="note-list-scroll">
		<div class="note-list-header">
			<z-heading size="xl" tag="h1">Notes</z-heading>
			<div class="note-list-header-actions">
				<z-button kind="ghost" is-icon aria-label="Switch theme" onclick={toggleTheme}>
					<z-icon name="circle-half"></z-icon>
				</z-button>
				{#if isSyncConfigured}
					<z-button kind="ghost" is-icon aria-label={accountLabel} onclick={openAccount}>
						{#if isSignedIn}
							<z-avatar size="xs" name={userName} src={userPicture}></z-avatar>
						{/if}
						{#if !isSignedIn}
							<z-icon name="user-circle"></z-icon>
						{/if}
					</z-button>
				{/if}
			</div>
		</div>

		<z-input type="search" aria-label="Search notes" placeholder="Search notes" can-clear oninput={handleSearchInput}>
			<z-icon slot="start" name="magnifying-glass"></z-icon>
		</z-input>

		<div class="note-list-tags">
			<z-chip-group aria-label="Filter by tag" size="sm" tone="secondary" value={selectedTags} onchange={handleTagChange}>
				{#each tags as tag (tag)}
					<z-chip value={tag}>{tag}</z-chip>
				{/each}
			</z-chip-group>
		</div>

		{#if hasVisibleNotes}
			<div class="note-list-groups">
				<NoteSection label="Pinned" notes={pinnedNotes} />
				<NoteSection label="Notes" notes={otherNotes} />
			</div>
		{/if}

		{#if isFirstNoteMissing}
			<z-empty-state heading="No notes yet" description="Tap New note to write your first one.">
				<z-icon slot="icon" name="note-pencil" size="xl"></z-icon>
			</z-empty-state>
		{/if}

		{#if isFilteredEmpty}
			<z-empty-state heading="No notes match" description="Try another search or tag.">
				<z-icon slot="icon" name="magnifying-glass" size="xl"></z-icon>
			</z-empty-state>
		{/if}
	</div>

	<div class="note-list-action">
		<z-button size="lg" tone="secondary" onclick={handleNewNote}>
			<z-icon slot="start" name="plus"></z-icon>
			New note
		</z-button>
	</div>
</section>

<AccountDrawer />
