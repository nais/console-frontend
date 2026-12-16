<script lang="ts">
	import { resolve } from '$app/paths';
	import { ArrowRightIcon, ShieldCheckmarkIcon } from '#lib/icons/index.js';
	import { Heading } from '#lib/shadcn/ui/index.js';
</script>

<section class="features" aria-labelledby="features-heading">
	<Heading id="features-heading" as="h2">Features</Heading>
	<p>Choose a service to manage its settings for your environments.</p>
	<ul class="feature-list">
		<li>
			<a
				class="feature-card"
				href={resolve('/(console)/admin/features/sts')}
				aria-labelledby="sts-card-heading"
				aria-describedby="sts-card-description"
			>
				<ShieldCheckmarkIcon aria-hidden="true" />
				<Heading id="sts-card-heading" as="h3">Security Token Service (STS)</Heading>
				<p id="sts-card-description">
					STS lets applications exchange a trusted sign-in token for a short-lived token they can
					use to call another service. Configure which token issuers STS can trust in each
					environment.
				</p>
				<span class="card-action">Manage STS settings <ArrowRightIcon aria-hidden="true" /></span>
			</a>
		</li>
	</ul>
</section>

<style>
	.features,
	.feature-card {
		display: grid;
		gap: var(--nais-space-12);
	}

	.feature-list {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
		gap: var(--nais-space-16);
		max-width: 46rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.feature-card {
		height: 100%;
		padding: var(--nais-space-20);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: var(--card);
		color: var(--card-foreground);
		text-decoration: none;
	}

	.feature-card:hover {
		border-color: var(--border-strong);
	}

	.feature-card:focus-visible {
		outline: 2px solid var(--ring);
		outline-offset: 2px;
	}

	.card-action {
		display: flex;
		align-items: center;
		gap: var(--nais-space-8);
		text-decoration: underline;
	}
</style>
