<script lang="ts">
	import NoteRow from '../note-row/NoteRow.svelte'
	import type { NoteT } from '../../notes/notes-data'
	import './note-section.css'

	type NoteSectionPropsT = {
		label: string
		notes: NoteT[]
	}

	const props: NoteSectionPropsT = $props()
	const hasNotes = $derived(props.notes.length > 0)
</script>

{#if hasNotes}
	<z-list class="note-section" label={props.label}>
		{#each props.notes as note (note.id)}
			<z-list-row>
				<NoteRow {note} />
			</z-list-row>
		{/each}
	</z-list>
{/if}
