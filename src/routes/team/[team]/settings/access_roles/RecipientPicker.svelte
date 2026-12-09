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
	import { Alert, BodyShort, Button, Select } from '#lib/shadcn/ui/index.js';
	import AssignmentCombobox from './AssignmentCombobox.svelte';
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
	let teamQuery = $state('');
	let teamResults = $state.raw<{ slugs: string[]; next: string | null } | null>(null);
	let teamErrors = $state.raw<{ message: string }[]>([]);
	let teamLoading = $state(false);
	let recipientOpen = $state(false);
	const target = $derived({ team, callerID, recipientType, accountTeam });
	const isUser = $derived(recipientType === 'user');
	const audience = $derived(team ? undefined : tenantAudienceForRecipientType(recipientType));
	const recipientLabel = $derived(isUser ? 'User name or email' : 'Service account name');
	const recipientKind = $derived(isUser ? 'users' : 'service accounts');
	const scopeReady = $derived(isUser || !!accountTeam);
	const teamOptions = $derived(
		[
			...new Set([
				...(team ? [team, tenantScope] : [tenantScope]).filter((value) =>
					value.toLowerCase().includes(teamQuery.trim().toLowerCase())
				),
				...(teamResults?.slugs ?? [])
			])
		].map((id) => ({ id, label: id }))
	);
	const teamAction = $derived(
		teamErrors.length || teamResults?.next
			? {
					label: teamErrors.length ? 'Retry team search' : 'Load more teams',
					run: () => startTeamSearch(teamQuery.trim(), teamResults?.next)
				}
			: undefined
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
	const options = $derived(errors?.length ? [] : (results?.options ?? []));
	const recipientOptions = $derived(
		options.map(({ id, value, label }) => ({
			id,
			label: isUser && label ? `${label} · ${value}` : value
		}))
	);
	const noAccounts = $derived(
		!isUser &&
			scopeReady &&
			!current?.search &&
			!loading &&
			!errors?.length &&
			results?.options.length === 0 &&
			!results.pageInfo.hasNextPage
	);
	const recipientAction = $derived(
		errors?.length || results?.pageInfo.hasNextPage
			? {
					label: `${errors?.length ? 'Retry' : 'Load more'} ${recipientKind}`,
					run: () => startLookup(current?.search ?? '', { more: !errors?.length })
				}
			: undefined
	);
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
		} else {
			recipientOpen = true;
			if (!search) {
				resetLookup();
				if (!initial) startLookup('');
			} else if (current?.search !== search) {
				startLookup(search, { debounce: true });
			}
		}
	}

	async function chooseRecipient(option: Option) {
		recipientOpen = false;
		recipient = option.value;
		selectedName = option.label;
		resetLookup();
		selectRecipient(option.id);
		await focusField('change-recipient');
	}

	function chooseResult(id: string) {
		const option = options.find((option) => option.id === id);
		if (option) void chooseRecipient(option);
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
				recipientOpen &&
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

	function changeScope(scope: string) {
		accountTeam = scope;
		recipientOpen = false;
		recipient = '';
		selectRecipient('');
		resetLookup();
		if (scope && !initial) startLookup('');
	}

	function resetTeamSearch() {
		clearTimeout(teamTimer);
		teamRequest++;
		teamQuery = '';
		teamResults = null;
		teamErrors = [];
		teamLoading = false;
	}

	function updateTeamQuery(value: string) {
		changeScope('');
		resetTeamSearch();
		teamQuery = value;
		if (value.trim()) startTeamSearch(value.trim(), null, true);
	}

	function chooseTeam(scope: string) {
		resetTeamSearch();
		changeScope(scope);
	}

	function startTeamSearch(query: string, after?: string | null, debounce = false) {
		clearTimeout(teamTimer);
		const request = ++teamRequest;
		teamLoading = true;
		teamErrors = [];
		if (debounce) {
			teamTimer = setTimeout(() => void fetchTeams(request, query, after), 200);
		} else {
			void fetchTeams(request, query, after);
		}
	}

	async function fetchTeams(request: number, query: string, after?: string | null) {
		try {
			const result = await new TeamSwitcherSearchStore().fetch({
				variables: after ? { query, after } : { query },
				policy: 'NetworkOnly'
			});
			if (request !== teamRequest) return;
			if (result.errors?.length || !result.data) {
				teamErrors = result.errors?.length
					? result.errors
					: [{ message: 'Teams could not be loaded. Try again.' }];
				return;
			}
			const { nodes, pageInfo } = result.data.search;
			const matches = nodes.flatMap((node) => (node.__typename === 'Team' ? [node.slug] : []));
			teamResults = {
				slugs: after ? [...(teamResults?.slugs ?? []), ...matches] : matches,
				next: pageInfo.hasNextPage ? pageInfo.endCursor : null
			};
		} catch (error) {
			if (request !== teamRequest) return;
			teamErrors = [
				{ message: error instanceof Error ? error.message : 'Unable to search teams.' }
			];
		} finally {
			if (request === teamRequest) teamLoading = false;
		}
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
			recipientOpen = false;
			if (audience) {
				const label = grantAudienceLabel(audience);
				void chooseRecipient({ id: audience, value: label, label });
				return;
			}
			recipient = '';
			resetLookup();
			resetTeamSearch();
			if (!isUser) {
				accountTeam ||= team ?? tenantScope;
				if (!initial) startLookup('');
			}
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
		<AssignmentCombobox
			label="Service account team"
			listLabel="Matching teams"
			description="Choose a team or Tenant service accounts."
			query={teamQuery || accountTeam}
			value={accountTeam}
			options={teamOptions}
			loading={teamLoading}
			errors={teamErrors}
			status={teamLoading
				? 'Searching teams...'
				: !teamErrors.length && !teamOptions.length
					? 'No matching teams.'
					: undefined}
			action={teamAction}
			{disabled}
			onquery={updateTeamQuery}
			onselect={chooseTeam}
		/>
	{/if}
	<AssignmentCombobox
		id={`${uid}-recipient-search`}
		label={recipientLabel}
		listLabel={`Matching ${recipientKind}`}
		description={!scopeReady
			? 'Choose a team to see its service accounts.'
			: noAccounts
				? accountTeam === tenantScope
					? 'No tenant service accounts available.'
					: 'No service accounts available for this team.'
				: undefined}
		query={recipient}
		options={recipientOptions}
		bind:open={recipientOpen}
		disabled={disabled || !scopeReady || noAccounts}
		{loading}
		{errors}
		status={loading
			? `${current?.search ? 'Searching' : 'Loading'} ${recipientKind}...`
			: !errors?.length && results?.options.length === 0
				? `No matching ${recipientKind}.`
				: undefined}
		action={recipientAction}
		onquery={updateRecipient}
		onselect={chooseResult}
	/>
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
</style>
