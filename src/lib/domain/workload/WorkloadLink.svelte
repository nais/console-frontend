<script lang="ts">
	import { base as consoleBase } from '$app/paths';
	import { envTagVariant } from '#lib/envTagVariant.js';
	import WarningIcon from '#lib/icons/WarningIcon.svelte';
	import IconLabel from '#lib/ui/IconLabel.svelte';
	import TooltipAlignHack from '#lib/ui/TooltipAlignHack.svelte';
	import { BriefcaseClockIcon, PackageIcon } from '#lib/icons/index.js';

	interface Props {
		workload: {
			name: string;
			__typename: string | null;
			teamEnvironment: {
				environment: { name: string };
			};
			team: { slug: string };
		};
		hideTeam?: boolean;
		hideEnv?: boolean;
		warning?: string;
		hrefSuffix?: string;
	}
	let { workload, hideTeam, hideEnv, warning, hrefSuffix = '' }: Props = $props();
</script>

<IconLabel
	label={workload.name}
	description={hideTeam ? undefined : workload.team.slug}
	tag={hideEnv
		? undefined
		: {
				label: workload.teamEnvironment.environment.name,
				variant: envTagVariant(workload.teamEnvironment.environment.name)
			}}
	href="{consoleBase}/team/{workload.team.slug}/{workload.teamEnvironment.environment
		.name}/{workload.__typename === 'Job' ? 'job' : 'app'}/{workload.name}{hrefSuffix}"
>
	{#snippet icon()}
		{#if warning}
			<TooltipAlignHack content={warning}>
				<WarningIcon />
			</TooltipAlignHack>
		{:else if workload.__typename === 'Job'}
			<BriefcaseClockIcon />
		{:else}
			<PackageIcon />
		{/if}
	{/snippet}
</IconLabel>
