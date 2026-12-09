<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import {
		CreateValkeyAccessStore,
		type CreateValkeyAccess$result,
		ViewerAccessDecision,
		ValkeyMajorVersion,
		type ValkeyMajorVersion$options,
		ValkeyMaxMemoryPolicy,
		type ValkeyMaxMemoryPolicy$options,
		ValkeyMemory,
		type ValkeyMemory$options,
		ValkeyTier,
		type ValkeyTier$options
	} from '$houdini';
	import ExternalLink from '#lib/ui/ExternalLink.svelte';
	import { valkeyPlanCosts } from '#lib/utils/aivencost.js';
	import { majorVersionLabel } from '#lib/utils/formatters.js';
	import {
		Alert,
		BodyLong,
		BodyShort,
		Button,
		Checkbox,
		ErrorMessage,
		ReadMore,
		Select,
		TextField
	} from '#lib/shadcn/ui/index.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const { CreateValkeyEnvironments, CreateValkeyAvailability, UserInfo } = $derived(data);

	const environments = $derived(
		// Temporary hack: hide FSS environments by name instead of requiring a GCP project ID.
		// ($CreateValkeyEnvironments.data?.team.environments ?? []).filter((env) => !!env.gcpProjectID)
		($CreateValkeyEnvironments.data?.team.environments ?? []).filter(
			({ environment }) => !environment.name.endsWith('-fss')
		)
	);

	const form: PageProps['form'] = $derived(page.form);

	let name = $derived(form?.name ?? '');
	let environment = $derived(form?.environment ?? environments.at(0)?.environment.name ?? '');
	const caller = $derived($UserInfo.data?.me);
	const context = $derived({
		callerID: caller && 'id' in caller ? caller.id : undefined,
		team: data.teamSlug
	});
	const target = $derived({ context, name, environment });
	const initialCaller = $derived($CreateValkeyAvailability.data?.me);
	const initialAccess = $derived(
		context.callerID &&
			initialCaller &&
			'id' in initialCaller &&
			initialCaller.id === context.callerID &&
			$CreateValkeyAvailability.variables?.team === context.team &&
			!$CreateValkeyAvailability.fetching &&
			!$CreateValkeyAvailability.errors?.length
			? $CreateValkeyAvailability.data?.viewerAccess[0]
			: undefined
	);

	type AccessStatus = CreateValkeyAccess$result['viewerAccess'][number];
	type AccessCheck = {
		target: typeof target;
		status: AccessStatus | null;
		loading: boolean;
		error: string | null;
	};

	let access = $state.raw<AccessCheck | null>(null);
	const currentAccess = $derived(access?.target === target ? access : null);
	const preview = $derived(currentAccess?.status?.preview ?? initialAccess?.preview);
	const canCreate = $derived(
		preview === true
			? data.viewerIsMember
			: preview === false &&
					currentAccess?.status?.allowed === true &&
					currentAccess.status.decision === ViewerAccessDecision.ALLOWED &&
					!currentAccess.loading &&
					!currentAccess.error
	);

	async function checkAccess() {
		const checkedTarget = target;
		if (!checkedTarget.context.callerID || !checkedTarget.name || !checkedTarget.environment) {
			access = null;
			return;
		}

		const pending: AccessCheck = {
			target: checkedTarget,
			status: null,
			loading: true,
			error: null
		};
		access = pending;

		try {
			const query = new CreateValkeyAccessStore();
			const result = await query.fetch({
				policy: 'NetworkOnly',
				variables: {
					team: checkedTarget.context.team,
					environment: checkedTarget.environment,
					name: checkedTarget.name
				}
			});
			if (access !== pending || target !== checkedTarget) return;

			const responseCaller = result.data?.me;
			const status = result.data?.viewerAccess[0];
			if (result.errors?.length) {
				access = {
					...pending,
					loading: false,
					error: result.errors.map((error) => error.message).join(' ')
				};
			} else if (
				!responseCaller ||
				!('id' in responseCaller) ||
				responseCaller.id !== checkedTarget.context.callerID
			) {
				access = {
					...pending,
					loading: false,
					error: 'Your session has changed. Refresh the page to check access.'
				};
			} else if (!status) {
				access = {
					...pending,
					loading: false,
					error: 'Unable to check access to create Valkey. Try again.'
				};
			} else {
				access = { ...pending, status, loading: false };
			}
		} catch (error) {
			if (access !== pending || target !== checkedTarget) return;
			access = {
				...pending,
				loading: false,
				error:
					error instanceof Error
						? error.message
						: 'Unable to check access to create Valkey. Try again.'
			};
		}
	}

	let version = $derived((form?.version as ValkeyMajorVersion$options) ?? ValkeyMajorVersion.V9_1);
	let tier = $derived((form?.tier as ValkeyTier$options) ?? ValkeyTier.HIGH_AVAILABILITY);
	let memory = $derived((form?.memory as ValkeyMemory$options) ?? ValkeyMemory.GB_1);
	let maxMemoryPolicy = $derived(
		(form?.max_memory_policy as ValkeyMaxMemoryPolicy$options) ?? ValkeyMaxMemoryPolicy.NO_EVICTION
	);
	let persistenceDisabled = $derived((form?.persistence_disabled as boolean) ?? false);

	let readMoreOpen = $derived.by(() => {
		if (form?.persistence_disabled) {
			return true;
		}
		if (form?.databases && form.databases != '16') {
			return true;
		}
		if (form?.notify_keyspace_events && form.notify_keyspace_events != '') {
			return true;
		}

		return false;
	});

	const valkeyMemoryList = $derived.by(() => {
		return Object.values(ValkeyMemory).sort((a, b) => {
			const aParts = a.split('_');
			const bParts = b.split('_');

			if (aParts[0] === bParts[0]) {
				return Number(aParts[1]) - Number(bParts[1]);
			}
			return aParts[0] === 'GB' ? 1 : -1;
		});
	});

	function tierLabel(t: ValkeyTier$options) {
		switch (t) {
			case ValkeyTier.SINGLE_NODE:
				return 'Single node';
			case ValkeyTier.HIGH_AVAILABILITY:
				return 'High availability';
		}
	}

	function memoryLabel(m: ValkeyMemory$options) {
		const parts = m.split('_');
		return `${parts[1]} ${parts[0]}`;
	}

	function maxMemoryPolicyLabel(m: ValkeyMaxMemoryPolicy$options) {
		switch (m) {
			case ValkeyMaxMemoryPolicy.NO_EVICTION:
				return 'No eviction';
			case ValkeyMaxMemoryPolicy.ALLKEYS_LRU:
				return 'Allkeys LRU';
			case ValkeyMaxMemoryPolicy.ALLKEYS_LFU:
				return 'Allkeys LFU';
			case ValkeyMaxMemoryPolicy.VOLATILE_LRU:
				return 'Volatile LRU';
			case ValkeyMaxMemoryPolicy.VOLATILE_LFU:
				return 'Volatile LFU';
			case ValkeyMaxMemoryPolicy.ALLKEYS_RANDOM:
				return 'Allkeys random';
			case ValkeyMaxMemoryPolicy.VOLATILE_RANDOM:
				return 'Volatile random';
			case ValkeyMaxMemoryPolicy.VOLATILE_TTL:
				return 'Volatile TTL';
			default:
				return m;
		}
	}
</script>

<form
	method="POST"
	use:enhance={({ cancel }) => {
		if (!canCreate) cancel();
	}}
>
	<BodyLong style="margin-bottom: var(--nais-space-16);">
		This will create a new Valkey instance for <span style="font-weight: bold;">
			{data.teamSlug}
		</span>.
	</BodyLong>

	<TextField
		size="small"
		label="Instance name"
		name="name"
		required
		value={name}
		oninput={(event) => {
			name = event.currentTarget.value;
			checkAccess();
		}}
	/>

	<Select
		size="small"
		label="Environment"
		name="environment"
		required
		value={environment}
		onchange={(event) => {
			environment = event.currentTarget.value;
			checkAccess();
		}}
	>
		{#each environments ?? [] as env (env.environment.name)}
			<option value={env.environment.name}>{env.environment.name}</option>
		{/each}
	</Select>

	<Select size="small" label="Desired version" name="version" required bind:value={version}>
		{#each Object.values(ValkeyMajorVersion) as opt (opt)}
			<option value={opt}>{majorVersionLabel(opt)}</option>
		{/each}
	</Select>

	<Select size="small" label="Tier" name="tier" required bind:value={tier}>
		{#each Object.values(ValkeyTier) as opt (opt)}
			<option value={opt}>{tierLabel(opt)}</option>
		{/each}
	</Select>

	<Select size="small" label="Memory" name="memory" required bind:value={memory}>
		{#each valkeyMemoryList as opt (opt)}
			<option value={opt}>{memoryLabel(opt)}</option>
		{/each}
	</Select>

	<Select
		size="small"
		label="Max memory policy"
		name="max_memory_policy"
		bind:value={maxMemoryPolicy}
	>
		{#snippet description()}
			Automatically evict old data as you add new data, see the <ExternalLink
				href="https://valkey.io/topics/lru-cache/"
			>
				Valkey documentation
			</ExternalLink> for details.
		{/snippet}
		{#each Object.values(ValkeyMaxMemoryPolicy) as opt (opt)}
			<option value={opt}>{maxMemoryPolicyLabel(opt)}</option>
		{/each}
	</Select>

	<ReadMore header="Advanced options" size="small" open={readMoreOpen}>
		<TextField
			size="small"
			label="Notify keyspace events"
			name="notify_keyspace_events"
			value={form?.notify_keyspace_events ?? ''}
		>
			{#snippet description()}
				See the
				<ExternalLink href="https://valkey.io/topics/notifications">
					Valkey documentation
				</ExternalLink> for details.
			{/snippet}
		</TextField>
		<TextField
			size="small"
			label="Number of databases"
			name="databases"
			type="number"
			min={1}
			max={128}
			step={1}
			value={form?.databases ?? '16'}
		>
			{#snippet description()}
				Default is 16. Minimum 1, maximum 128. Changing this will cause a restart of the Valkey
				service.
			{/snippet}
		</TextField>
		<Checkbox
			name="persistence_disabled"
			size="small"
			bind:checked={persistenceDisabled}
			description="Disables RDB dumps and backups. All data is lost if the instance restarts."
		>
			Disable persistence
		</Checkbox>
	</ReadMore>

	<BodyShort>
		Estimated cost: <strong>
			{valkeyPlanCosts[tier][memory].toLocaleString('no-NO', {
				style: 'currency',
				currency: 'EUR'
			})}
		</strong> per month
	</BodyShort>

	{#if form?.error}
		<ErrorMessage>{form.error}</ErrorMessage>
	{/if}

	{#if tier === ValkeyTier.SINGLE_NODE && memory === ValkeyMemory.GB_1}
		<Alert variant="warning" size="small" style="margin-bottom: var(--nais-space-16);">
			This combination of tier and memory is not recommended for production workloads.<br />
			Limitations include no guarantees for uptime and availability, no detailed metrics, and limited
			backups.
		</Alert>
	{/if}

	{#if currentAccess?.error}
		<ErrorMessage>{currentAccess.error}</ErrorMessage>
	{/if}

	{#if preview !== true}
		{#if currentAccess?.loading}
			<BodyShort role="status">Checking access...</BodyShort>
		{:else if currentAccess?.status?.decision === ViewerAccessDecision.DENIED}
			<ErrorMessage>You do not have permission to create this Valkey instance.</ErrorMessage>
		{:else if currentAccess?.status?.decision === ViewerAccessDecision.UNRESOLVED_ATTRIBUTES}
			<BodyShort>Access could not be resolved. Check the instance name and environment.</BodyShort>
		{:else if !name || !environment}
			<BodyShort>Enter an instance name and select an environment to check access.</BodyShort>
		{/if}
		{#if !canCreate && !currentAccess?.loading && name && environment}
			<Button type="button" variant="secondary" onclick={checkAccess}>Check access</Button>
		{/if}
	{/if}

	<Button type="submit" disabled={!canCreate}>Create Valkey instance</Button>
</form>

<style>
	form {
		width: 600px;
	}

	form :global(:is(.sh-form-field, .sh-select-field)) {
		max-width: 400px;
	}

	form :global(> *) {
		margin-bottom: var(--nais-space-16);
	}
</style>
