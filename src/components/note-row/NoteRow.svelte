<script lang="ts">
	import { openNote } from '../../notes/notes-state.svelte'
	import { formatNoteTime, getOtherMemberNames, joinNames } from '../../notes/notes-data'
	import type { NoteT } from '../../notes/notes-data'
	import { accountState } from '../../sync/account-state.svelte'
	import './note-row.css'

	type NoteRowPropsT = {
		note: NoteT
	}

	const props: NoteRowPropsT = $props()
	const hasTitle = $derived(props.note.title.trim() !== '')
	const titleText = $derived(hasTitle ? props.note.title : 'Untitled')
	const hasTime = $derived(props.note.updatedAt > 0)
	const timeText = $derived(hasTime ? formatNoteTime(props.note.updatedAt) : '')
	const myEmail = $derived(accountState.user?.email ?? '')
	const otherNames = $derived(getOtherMemberNames(props.note, myEmail))
	const isShared = $derived(otherNames.length > 0)
	const sharedText = $derived(joinNames(otherNames))

	const handleClick = () => {
		openNote(props.note.id)
	}
</script>

<button class="note-row" onclick={handleClick}>
	<span class="note-row-title">{titleText}</span>
	<span class="note-row-preview">{props.note.preview}</span>
	<span class="note-row-meta">
		<span class="note-row-date">{timeText}</span>
		{#if isShared}
			<span class="note-row-shared" aria-label="Shared with {sharedText}">
				<z-icon name="users" size="sm"></z-icon>
				<span class="note-row-shared-names">{sharedText}</span>
			</span>
		{/if}
		{#each props.note.tags as tag (tag)}
			<z-badge size="sm" tone="secondary">{tag}</z-badge>
		{/each}
	</span>
</button>
