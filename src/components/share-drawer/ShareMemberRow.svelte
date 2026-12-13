<script lang="ts">
	import type { MemberT } from './share-types'

	type ShareMemberRowPropsT = {
		member: MemberT
		canRemove: boolean
		onRemove: (email: string) => void
	}

	const props: ShareMemberRowPropsT = $props()
	const isOwner = $derived(props.member.role === 'owner')
	const hasName = $derived(props.member.name !== '' && props.member.name !== props.member.email)
	const displayName = $derived(hasName ? props.member.name : props.member.email)
	const roleLabel = $derived(isOwner ? 'Owner' : 'Can edit')
	const showsRemove = $derived(props.canRemove && !isOwner)
	const removeLabel = $derived(`Remove ${displayName}`)

	const handleRemove = () => {
		props.onRemove(props.member.email)
	}
</script>

<z-avatar size="sm" name={displayName} src={props.member.picture}></z-avatar>
<div class="share-member">
	<z-text weight={600}>{displayName}</z-text>
	<z-text size="sm" color="muted">{props.member.email} · {roleLabel}</z-text>
</div>
{#if showsRemove}
	<z-button kind="ghost" size="sm" is-icon aria-label={removeLabel} onclick={handleRemove}>
		<z-icon name="x"></z-icon>
	</z-button>
{/if}
