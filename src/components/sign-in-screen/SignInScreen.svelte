<script lang="ts">
	import { checkHasPendingJoin, startSignIn } from '../../sync/account-state.svelte'
	import './sign-in-screen.css'

	const hasPendingJoin = checkHasPendingJoin()
	const joinText = 'Sign in to open the note that was shared with you.'
	const welcomeText = 'Your notes on every device, and live editing with the people you share them with.'
	const introText = hasPendingJoin ? joinText : welcomeText
</script>

<section class="sign-in-screen">
	<div class="sign-in-screen-intro">
		<z-heading size="xl" tag="h1">Lexicon</z-heading>
		<z-text color="muted">{introText}</z-text>
	</div>

	<z-button size="lg" is-full-width onclick={startSignIn}>
		<z-icon slot="start" name="google-logo"></z-icon>
		Continue with Google
	</z-button>
</section>
