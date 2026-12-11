<script lang="ts">
	import { base as consoleBase } from '$app/paths';
	import { page } from '$app/state';
	import { graphql, type Manifest as ManifestFragment } from '$houdini';
	import Manifest from '#lib/domain/resources/Manifest.svelte';
	import {
		appPermissions,
		workloadActionDisabledReason,
		type WorkloadAccess
	} from '#lib/domain/workload/actionAccess.js';
	import ActionConfirm from '#lib/ui/ActionConfirm.svelte';
	import HeaderActions from '#lib/ui/HeaderActions.svelte';
	import PageModal, { pageModalClick } from '#lib/ui/PageModal.svelte';
	import {
		ActionMenu,
		ActionMenuDivider,
		ActionMenuItem,
		Button,
		Heading,
		Modal
	} from '#lib/shadcn/ui/index.js';
	import EnvPage from './env/+page.svelte';
	import ImagePage from './image/+page.svelte';
	import ResizePage from './resize/+page.svelte';
	import {
		ArrowCirclepathIcon,
		ArrowsUpDownIcon,
		FileTextIcon,
		MenuElipsisVerticalIcon,
		PackageIcon,
		PencilWritingIcon,
		StopIcon,
		TrashIcon
	} from '#lib/icons/index.js';

	interface Props {
		workloadAccess: WorkloadAccess | null;
		app: ManifestFragment & { id: string; deletionStartedAt: Date | null };
	}

	let { workloadAccess, app }: Props = $props();

	let application = $derived(page.params.app);
	let environment = $derived(page.params.env);
	let teamSlug = $derived(page.params.team);
	const deletionReason = $derived(
		app.deletionStartedAt === null
			? undefined
			: 'Unavailable while this application is being deleted.'
	);
	const updateDisabledReason = $derived(
		workloadActionDisabledReason(workloadAccess, app.id, appPermissions.update)
	);
	const restartDisabledReason = $derived(
		workloadActionDisabledReason(workloadAccess, app.id, appPermissions.restart, deletionReason)
	);
	const stopDisabledReason = $derived(updateDisabledReason ?? deletionReason);
	const deleteDisabledReason = $derived(
		workloadActionDisabledReason(workloadAccess, app.id, appPermissions.delete)
	);

	const restartAppMutation = graphql(`
		mutation RestartApp($team: Slug!, $environment: String!, $application: String!) {
			restartApplication(
				input: { teamSlug: $team, environmentName: $environment, name: $application }
			) {
				application {
					name
				}
			}
		}
	`);

	const stopAppMutation = graphql(`
		mutation StopApp($team: Slug!, $environment: String!, $application: String!) {
			updateApplication(
				input: {
					teamSlug: $team
					environmentName: $environment
					name: $application
					replicas: { min: 0, max: 0 }
				}
			) {
				application {
					name
				}
			}
		}
	`);

	let restart = $state(false);
	let stop = $state(false);
	let showManifest = $state(false);

	const openRestart = () => {
		restart = true;
	};

	const openStop = () => {
		stop = true;
	};

	const submitRestart = async (): Promise<{ ok: boolean; message: string }> => {
		if (!application || !environment || !teamSlug) {
			return { ok: false, message: 'Application or environment is not defined.' };
		}
		const result = await restartAppMutation.mutate({ application, environment, team: teamSlug });
		if (result.errors) {
			return { ok: false, message: result.errors.map((e) => e.message).join(', ') };
		}
		return { ok: true, message: 'Successfully restarted application.' };
	};

	const submitStop = async (): Promise<{ ok: boolean; message: string }> => {
		if (!application || !environment || !teamSlug) {
			return { ok: false, message: 'Application or environment is not defined.' };
		}
		const result = await stopAppMutation.mutate({ application, environment, team: teamSlug });
		if (result.errors) {
			return { ok: false, message: result.errors.map((e) => e.message).join(', ') };
		}
		return {
			ok: true,
			message:
				'Successfully stopped application. It will not receive traffic until it is resized again.'
		};
	};
</script>

<HeaderActions>
	<ActionMenu>
		{#snippet trigger(props)}
			<Button
				variant="secondary"
				size="small"
				icon={MenuElipsisVerticalIcon}
				iconPosition="right"
				{...props}
			>
				Actions
			</Button>
		{/snippet}
		<ActionMenuItem
			icon={ArrowCirclepathIcon}
			onselect={openRestart}
			disabledReason={restartDisabledReason}
		>
			Restart
		</ActionMenuItem>
		<ActionMenuItem icon={StopIcon} onselect={openStop} disabledReason={stopDisabledReason}>
			Stop
		</ActionMenuItem>
		<ActionMenuItem
			icon={ArrowsUpDownIcon}
			href="{consoleBase}/team/{teamSlug}/{environment}/app/{application}/resize"
			onselect={pageModalClick}
			disabledReason={updateDisabledReason}
		>
			Resize
		</ActionMenuItem>
		<ActionMenuItem
			icon={PencilWritingIcon}
			href="{consoleBase}/team/{teamSlug}/{environment}/app/{application}/env"
			onselect={pageModalClick}
			disabledReason={updateDisabledReason}
		>
			Set environment variables
		</ActionMenuItem>
		<ActionMenuItem
			icon={PackageIcon}
			href="{consoleBase}/team/{teamSlug}/{environment}/app/{application}/image"
			onselect={pageModalClick}
			disabledReason={updateDisabledReason}
		>
			Set image version
		</ActionMenuItem>
		<ActionMenuItem icon={FileTextIcon} onselect={() => (showManifest = true)}>
			View manifest
		</ActionMenuItem>
		<ActionMenuDivider />
		<ActionMenuItem
			href="{consoleBase}/team/{teamSlug}/{environment}/app/{application}/delete"
			icon={TrashIcon}
			variant="danger"
			disabledReason={deleteDisabledReason}
		>
			Delete
		</ActionMenuItem>
	</ActionMenu>
</HeaderActions>

<ActionConfirm
	bind:open={restart}
	onconfirm={submitRestart}
	confirmDisabled={!!restartDisabledReason}
>
	{#snippet header()}
		<Heading as="h2" size="medium">Restart {application}</Heading>
	{/snippet}
	This will restart all instances of
	<strong>{application}</strong> in
	<strong>{environment}</strong>.
	<br />
	Are you sure?
</ActionConfirm>

<ActionConfirm bind:open={stop} onconfirm={submitStop} confirmDisabled={!!stopDisabledReason}>
	{#snippet header()}
		<Heading as="h2" size="medium">Stop {application}</Heading>
	{/snippet}
	This will stop
	<strong>{application}</strong> in
	<strong>{environment}</strong> by scaling replicas to 0.
	<br />
	The application will not receive any traffic until it is resized.
	<br /><br />
	Are you sure?
</ActionConfirm>

<Modal bind:open={showManifest} closeButton width="medium">
	{#snippet header()}
		<Heading as="h2" size="small">Manifest &ndash; {application}</Heading>
	{/snippet}
	<Manifest workload={app} />
</Modal>

{#if page.state.modalHref?.includes('/resize')}
	<PageModal content={ResizePage} header="Resize app" />
{:else if page.state.modalHref?.includes('/env')}
	<PageModal content={EnvPage} header="Set environment variables" />
{:else if page.state.modalHref?.includes('/image')}
	<PageModal content={ImagePage} header="Set image version" />
{/if}
