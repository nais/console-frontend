<script lang="ts">
	import {
		TeamAccessServiceAccountsStore,
		TeamAccessTeamServiceAccountsStore,
		TeamAccessUsersStore,
		TeamSwitcherSearchStore,
		type TeamAccessServiceAccounts$result,
		type TeamAccessTeamServiceAccounts$result,
		type TeamAccessUsers$result
	} from '$houdini';
	import { onDestroy, tick } from 'svelte';
	import { Alert, BodyShort, Button, Select, TextField } from '#lib/shadcn/ui/index.js';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import type { AssignmentResult } from './assignment';
	import {
		grantAudienceLabel,
		tenantAudienceForRecipientType,
		tenantGrantRecipients
	} from './grantAudience';

	let {
		team,
		callerID,
		TeamAccessUsers,
		TeamAccessTeamServiceAccounts,
		formData,
		recipientID = $bindable(''),
		onrecipientchange,
		hasDraft = false,
		disabled = false
	}: {
		team?: string;
		callerID: string;
		TeamAccessUsers: TeamAccessUsersStore;
		TeamAccessTeamServiceAccounts:
			TeamAccessTeamServiceAccountsStore | TeamAccessServiceAccountsStore;
		formData?: AssignmentResult | null;
		recipientID?: string;
		onrecipientchange?: (recipientID: string) => void;
		hasDraft?: boolean;
		disabled?: boolean;
	} = $props();
	const uid = $props.id();
	const tenantScope = 'Tenant service accounts';
	let recipientType = $derived(formData?.recipientType ?? 'user');
	let recipient = $derived(formData?.recipient ?? '');
	let accountTeam = $derived(team ? formData?.serviceAccountTeam || team : tenantScope);
	let selectedName = $state('');
	let confirmingChange = $state(false);
	let teams = $state<string[]>([]);
	let teamErrors = $state.raw<{ message: string }[]>([]);
	let teamLoading = $state(false);
	const target = $derived({ team, callerID, recipientType, accountTeam });
	const isUser = $derived(recipientType === 'user');
	const audience = $derived(team ? undefined : tenantAudienceForRecipientType(recipientType));
	const recipientLabel = $derived(isUser ? 'User name or email' : 'Service account name');
	const recipientKind = $derived(isUser ? 'users' : 'service accounts');
	const scopeReady = $derived(
		isUser ||
			accountTeam === team ||
			accountTeam === tenantScope ||
			teams.includes(accountTeam) ||
			(!!formData?.recipientID && accountTeam === formData.serviceAccountTeam)
	);
	type PickerQuery =
		TeamAccessUsersStore | TeamAccessServiceAccountsStore | TeamAccessTeamServiceAccountsStore;
	type PickerData =
		| TeamAccessUsers$result
		| TeamAccessServiceAccounts$result
		| TeamAccessTeamServiceAccounts$result;
	type Lookup = {
		target: typeof target;
		query: PickerQuery;
		search: string;
		data: PickerData | null;
		loading: boolean;
		errors: { message: string }[];
	};
	let lookup = $state.raw<Lookup | null>(null);
	const current = $derived(lookup?.target === target ? lookup : null);
	const initial = $derived(
		isUser
			? $TeamAccessUsers
			: !team ||
				  (accountTeam === team &&
						$TeamAccessTeamServiceAccounts.variables &&
						'team' in $TeamAccessTeamServiceAccounts.variables &&
						$TeamAccessTeamServiceAccounts.variables.team === team)
				? $TeamAccessTeamServiceAccounts
				: null
	);
	const loading = $derived(current?.loading ?? initial?.fetching ?? false);
	const errors = $derived(current?.errors ?? initial?.errors);
	const results = $derived(pickerOptions(current ? current.data : initial?.data));
	const showResults = $derived(scopeReady && (!isUser || !!recipient.trim()));
	type Option = { id: string; value: string; label: string };
	let recipientTimer: ReturnType<typeof setTimeout>;
	let teamTimer: ReturnType<typeof setTimeout>;
	let teamRequest = 0;
	onDestroy(() => {
		resetLookup();
		clearTimeout(teamTimer);
		teamRequest++;
	});

	function pickerOptions(data?: PickerData | null) {
		if (!data) return null;
		if ('users' in data) {
			return {
				options: data.users.edges.map(({ node: { id, email, name } }) => ({
					id,
					value: email,
					label: name
				})),
				pageInfo: data.users.pageInfo
			};
		}
		const connection = 'team' in data ? data.team.serviceAccounts : data.serviceAccounts;
		return {
			options: connection.edges.map(({ node: { id, name, team } }) => ({
				id,
				value: `${name} (${team?.slug ?? 'tenant'})`,
				label: name
			})),
			pageInfo: connection.pageInfo
		};
	}

	function updateRecipient(value: string) {
		const search = value.trim();
		const matches = (option: { value: string }) =>
			isUser ? option.value.toLowerCase() === search.toLowerCase() : option.value === value;
		const match =
			(!errors?.length && (current?.data || !loading)
				? results?.options.find(matches)
				: undefined) ??
			(!initial?.fetching && !initial?.errors?.length
				? pickerOptions(initial?.data)?.options.find(matches)
				: undefined);
		recipient = value;
		if (match) {
			void chooseRecipient(match);
		} else if (!search) {
			resetLookup();
			if (!initial) startLookup('');
		} else if (current?.search !== search) {
			startLookup(search, { debounce: true });
		}
	}

	async function chooseRecipient(option: Option) {
		recipient = option.value;
		selectedName = option.label;
		resetLookup();
		selectRecipient(option.id);
		await focusField('change-recipient');
	}

	async function focusField(field: string) {
		await tick();
		document.getElementById(`${uid}-${field}`)?.focus();
	}

	function changeRecipient() {
		if (hasDraft && !confirmingChange) {
			confirmingChange = true;
			void focusField('keep-recipient');
			return;
		}
		confirmingChange = false;
		if (audience) recipientType = 'user';
		recipient = '';
		selectedName = '';
		selectRecipient('');
		if (!initial) startLookup('');
		void focusField('recipient-search');
	}

	function selectRecipient(id: string) {
		if (recipientID === id) return;
		recipientID = id;
		onrecipientchange?.(id);
	}

	function resetLookup() {
		clearTimeout(recipientTimer);
		lookup = null;
	}

	function startLookup(search: string, { more = false, debounce = false } = {}) {
		if (!scopeReady) return;
		clearTimeout(recipientTimer);
		const pending: Lookup = {
			target,
			query: more
				? (current?.query ?? (isUser ? TeamAccessUsers : TeamAccessTeamServiceAccounts))
				: isUser
					? new TeamAccessUsersStore()
					: accountTeam === tenantScope
						? new TeamAccessServiceAccountsStore()
						: new TeamAccessTeamServiceAccountsStore(),
			search,
			data: more ? (current?.data ?? initial?.data ?? null) : null,
			loading: true,
			errors: []
		};
		lookup = pending;
		if (debounce) {
			recipientTimer = setTimeout(() => void fetchRecipients(pending), 200);
		} else {
			void fetchRecipients(pending, more);
		}
	}

	async function fetchRecipients(pending: Lookup, more = false) {
		const { query, target: requestedTarget, search } = pending;
		const params = {
			policy: 'NetworkOnly',
			variables: search ? { filter: { search } } : {}
		} as const;
		try {
			const result = more
				? await query.loadNextPage()
				: query instanceof TeamAccessTeamServiceAccountsStore
					? await query.fetch({
							...params,
							variables: { ...params.variables, team: requestedTarget.accountTeam }
						})
					: query instanceof TeamAccessUsersStore
						? await query.fetch(params)
						: await query.fetch(params);
			if (lookup !== pending || target !== requestedTarget) return;
			lookup = {
				...pending,
				loading: false,
				data: result.data ?? pending.data,
				errors: result.errors?.length
					? result.errors
					: !result.data
						? [{ message: `Could not load ${recipientKind}. Try again.` }]
						: []
			};
			if (
				search &&
				isUser &&
				recipient.trim() === search &&
				!lookup.errors.length &&
				!recipientID
			) {
				const match = pickerOptions(result.data)?.options.find(
					(option) => option.value.toLowerCase() === search.toLowerCase()
				);
				if (match) void chooseRecipient(match);
			}
		} catch (error) {
			if (lookup !== pending || target !== requestedTarget) return;
			lookup = {
				...pending,
				loading: false,
				errors: [
					{ message: error instanceof Error ? error.message : `Unable to load ${recipientKind}.` }
				]
			};
		}
	}

	function changeTeam(value: string) {
		accountTeam = value;
		recipient = '';
		selectRecipient('');
		resetLookup();
		teamErrors = [];
		clearTimeout(teamTimer);
		const request = ++teamRequest;
		teamLoading = false;
		if (scopeReady) {
			if (!initial) startLookup('');
			return;
		}
		teamLoading = true;
		teamTimer = setTimeout(async () => {
			try {
				const result = await new TeamSwitcherSearchStore().fetch({
					variables: { query: value },
					policy: 'NetworkOnly'
				});
				if (request !== teamRequest) return;
				teams = (result.data?.search.nodes ?? []).flatMap((node) =>
					node.__typename === 'Team' ? [node.slug] : []
				);
				teamErrors = result.errors?.length
					? result.errors
					: !result.data
						? [{ message: 'Teams could not be loaded. Try typing again.' }]
						: [];
			} catch (error) {
				if (request !== teamRequest) return;
				teamErrors = [
					{ message: error instanceof Error ? error.message : 'Unable to search teams.' }
				];
			} finally {
				if (request === teamRequest) teamLoading = false;
			}
		}, 200);
	}
</script>

<input type="hidden" name="recipientID" value={recipientID} />
<input type="hidden" name="recipientType" value={recipientType} />
<input type="hidden" name="recipient" value={recipientID ? recipient : ''} />
<input type="hidden" name="serviceAccountTeam" value={isUser ? '' : accountTeam} />
{#if recipientID}
	<div class="recipient-summary">
		<div>
			<BodyShort><strong>{selectedName || recipient}</strong></BodyShort>
			<BodyShort>
				{isUser ? 'User' : audience ? 'Tenant group' : 'Service account'}{selectedName &&
				selectedName !== recipient
					? ` · ${recipient}`
					: ''}
			</BodyShort>
		</div>
		{#if !confirmingChange}
			<Button
				id={`${uid}-change-recipient`}
				type="button"
				variant="tertiary"
				{disabled}
				onclick={changeRecipient}
			>
				Change selection
			</Button>
		{/if}
	</div>
	{#if audience}
		<Alert variant="warning">
			{audience === 'TENANT_USERS'
				? 'These assignments apply to current and future tenant users, excluding users synced from the nais.io organization.'
				: 'These assignments apply to everyone who signs in, including future users.'}
		</Alert>
	{/if}
	{#if confirmingChange}
		<Alert variant="warning">
			Changing who roles are assigned to will clear the roles you’ve added.
		</Alert>
		<div class="recipient-actions">
			<Button
				id={`${uid}-keep-recipient`}
				type="button"
				variant="secondary"
				{disabled}
				onclick={() => {
					confirmingChange = false;
					void focusField('change-recipient');
				}}
			>
				Keep selection
			</Button>
			<Button type="button" variant="tertiary" {disabled} onclick={changeRecipient}>
				Change selection
			</Button>
		</div>
	{/if}
{:else}
	<Select
		label="Assign to"
		value={recipientType}
		{disabled}
		onchange={(event) => {
			recipientType = event.currentTarget.value;
			if (audience) {
				const label = grantAudienceLabel(audience);
				void chooseRecipient({ id: audience, value: label, label });
				return;
			}
			recipient = '';
			resetLookup();
			clearTimeout(teamTimer);
			teamRequest++;
			teamLoading = false;
			teamErrors = [];
			if (!isUser && !initial) startLookup('');
		}}
	>
		{#if !team}
			{#each tenantGrantRecipients as { type, audience } (type)}
				<option value={type}>{grantAudienceLabel(audience)}</option>
			{/each}
		{/if}
		<option value="user">User</option>
		<option value="service-account">Service account</option>
	</Select>
	{#if !isUser && team}
		<TextField
			label="Service account team"
			description="Choose a team or Tenant service accounts."
			value={accountTeam}
			list={`${uid}-teams`}
			{disabled}
			autocomplete="off"
			oninput={(event) => changeTeam(event.currentTarget.value)}
		/>
		<datalist id={`${uid}-teams`}>
			<option value={team}>{team}</option>
			<option value={tenantScope}>{tenantScope}</option>
			{#each teams.filter((slug) => slug !== team) as slug (slug)}
				<option value={slug}>{slug}</option>
			{/each}
		</datalist>
		<GraphErrors errors={teamErrors} />
		{#if teamLoading}<BodyShort role="status">Searching teams...</BodyShort>{/if}
	{/if}
	<TextField
		id={`${uid}-recipient-search`}
		label={recipientLabel}
		value={recipient}
		disabled={disabled || !scopeReady}
		autocomplete="off"
		oninput={(event) => updateRecipient(event.currentTarget.value)}
	/>
	{#if showResults}
		<GraphErrors {errors} />
		{#if loading}
			<BodyShort role="status">
				{`${current?.search ? 'Searching' : 'Loading'} ${recipientKind}...`}
			</BodyShort>
		{:else if errors?.length}
			<Button
				type="button"
				variant="secondary"
				{disabled}
				onclick={() => startLookup(current?.search ?? '')}
			>
				Retry {recipientKind}
			</Button>
		{:else if results && !results.options.length}
			<BodyShort role="status">No matching {recipientKind}.</BodyShort>
		{/if}
		{#if results?.options.length && !errors?.length}
			{#if !loading}
				<BodyShort role="status" class="sr-only">
					{results.options.length}
					{results.options.length === 1 ? 'result' : 'results'} shown.
				</BodyShort>
			{/if}
			<ul class="recipient-results" aria-label="Matching {recipientKind}">
				{#each results.options as option (option.id)}
					<li>
						<Button
							type="button"
							variant="tertiary"
							size="small"
							disabled={disabled || loading}
							onclick={() => chooseRecipient(option)}
						>
							{isUser && option.label ? `${option.label} · ${option.value}` : option.value}
						</Button>
					</li>
				{/each}
			</ul>
		{/if}
		{#if results?.pageInfo.hasNextPage && !errors?.length}
			<Button
				type="button"
				variant="secondary"
				disabled={disabled || loading}
				onclick={() => startLookup(current?.search ?? '', { more: true })}
			>
				Load more {recipientKind}
			</Button>
		{/if}
	{/if}
{/if}

<style>
	.recipient-summary,
	.recipient-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--nais-space-8) var(--nais-space-16);
	}
	.recipient-summary {
		justify-content: space-between;
		padding: var(--nais-space-12);
		border: var(--sh-border-width) solid var(--border);
		border-radius: var(--nais-radius-8);
		background: var(--card);
		overflow-wrap: anywhere;
	}
	.recipient-results {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.recipient-results :global(button) {
		max-width: 100%;
		height: auto;
		min-height: var(--nais-space-32);
		white-space: normal;
		overflow-wrap: anywhere;
		text-align: start;
	}
</style>
