<script lang="ts">
	import { liveState } from '../../sync/live-note.svelte'
	import './presence-avatars.css'

	const maxShownPeers = 3
	const peers = $derived(liveState.peers)
	const hasPeers = $derived(peers.length > 0)
	const peerNames = $derived(peers.map((peer) => peer.name).join(', '))
	const presenceLabel = $derived(`Also here: ${peerNames}`)
</script>

{#if hasPeers}
	<z-avatar-stack class="presence-avatars" size="sm" max={maxShownPeers} aria-label={presenceLabel} title={presenceLabel}>
		{#each peers as peer (peer.email)}
			<z-avatar size="sm" name={peer.name} src={peer.picture} tone={peer.tone}></z-avatar>
		{/each}
	</z-avatar-stack>
{/if}
