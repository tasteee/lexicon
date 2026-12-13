<script lang="ts">
	import { toggleTheme } from '@tasteee/zest'
	import NoteSection from '../note-section/NoteSection.svelte'
	import {
		getOtherNotes,
		getPinnedNotes,
		getTags,
		getVisibleNotes,
		notesState,
		selectTag,
		setSearchText,
		startNewNote
	} from '../../notes/notes-state.svelte'
	import './note-list.css'

	const tags = $derived(getTags())
	const pinnedNotes = $derived(getPinnedNotes())
	const otherNotes = $derived(getOtherNotes())
	const hasVisibleNotes = $derived(getVisibleNotes().length > 0)
	const isEmpty = $derived(!hasVisibleNotes)
	const selectedTags = $derived([notesState.selectedTag])

	const handleSearchInput = (event: CustomEvent<{ value: string }>) => {
		setSearchText(event.detail.value)
	}

	const handleTagChange = (event: CustomEvent<{ value: string[] }>) => {
		selectTag(event.detail.value[0])
	}
</script>

<section class="note-list">
	<div class="note-list-scroll">
		<div class="note-list-header">
			<z-heading size="xl" tag="h1">Notes</z-heading>
			<z-button kind="ghost" is-icon aria-label="Switch theme" onclick={toggleTheme}>
				<z-icon name="circle-half"></z-icon>
			</z-button>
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

		{#if isEmpty}
			<z-empty-state heading="No notes match" description="Try another search or tag.">
				<z-icon slot="icon" name="magnifying-glass" size="xl"></z-icon>
			</z-empty-state>
		{/if}
	</div>

	<div class="note-list-action">
		<z-button size="lg" tone="secondary" onclick={startNewNote}>
			<z-icon slot="start" name="plus"></z-icon>
			New note
		</z-button>
	</div>
</section>
