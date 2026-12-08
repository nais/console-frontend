<script lang="ts">
	import {
		TeamAccessServiceAccountsStore,
		TeamAccessTeamServiceAccountsStore,
		TeamSwitcherSearchStore,
		type TeamAccessUsersStore,
		type TeamAccessServiceAccounts$result
	} from '$houdini';
	import { onDestroy } from 'svelte';
	import { BodyShort, Button, Select, TextField } from '#lib/shadcn/ui/index.js';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import type { AssignmentResult } from './assignment';

	let {
		team,
		callerID,
		TeamAccessUsers,
		TeamAccessTeamServiceAccounts,
		formData,
		recipientID = $bindable(''),
		onrecipientchange,
		disabled = false
	}: {
		team: string;
		callerID: string;
		TeamAccessUsers: TeamAccessUsersStore;
		TeamAccessTeamServiceAccounts: TeamAccessTeamServiceAccountsStore;
		formData?: AssignmentResult | null;
		recipientID?: string;
		onrecipientchange?: (recipientID: string) => void;
		disabled?: boolean;
	} = $props();
	const uid = $props.id();
	let recipientType = $derived(formData?.recipientType ?? 'user');
	let recipient = $derived(formData?.recipient ?? '');
	let accountTeam = $derived(formData?.serviceAccountTeam ?? team);
	let teams = $state<string[]>([]);
	let teamErrors = $state.raw<{ message: string }[]>([]);
	let teamLoading = $state(false);
	let userErrors = $state.raw<{ message: string }[]>([]);
	let userLoading = $state(false);
	const target = $derived({ team, callerID, recipientType, accountTeam });
	type Accounts = TeamAccessServiceAccounts$result['serviceAccounts'];
	type AccountQuery = TeamAccessServiceAccountsStore | TeamAccessTeamServiceAccountsStore;
	let accounts = $state.raw<{
		target: typeof target;
		query: AccountQuery;
		data: Accounts | null;
		loading: boolean;
		errors: { message: string }[];
	} | null>(null);
	const currentAccounts = $derived(accounts?.target === target ? accounts : null);
	const initialAccounts = $derived(
		accountTeam === team && $TeamAccessTeamServiceAccounts.variables?.team === team
			? $TeamAccessTeamServiceAccounts.data?.team.serviceAccounts
			: null
	);
	const availableAccounts = $derived(currentAccounts?.data ?? initialAccounts);
	const accountErrors = $derived(
		currentAccounts?.errors ?? (accountTeam === team ? $TeamAccessTeamServiceAccounts.errors : null)
	);
	const accountLoading = $derived(currentAccounts?.loading ?? false);
	const userMatches = $derived(
		($TeamAccessUsers.data?.users.nodes ?? []).filter((user) =>
			`${user.name} ${user.email}`.toLowerCase().includes(recipient.trim().toLowerCase())
		)
	);
	const accountLabel = (account: Accounts['nodes'][number]) =>
		`${account.name} (${account.team?.slug ?? 'tenant'})`;
	const accountMatches = $derived(
		(availableAccounts?.nodes ?? []).filter((account) =>
			accountLabel(account).toLowerCase().includes(recipient.trim().toLowerCase())
		)
	);
	let searchTimer: ReturnType<typeof setTimeout>;
	let teamRequest = 0;
	onDestroy(() => {
		clearTimeout(searchTimer);
		teamRequest++;
	});

	function updateRecipient(value: string) {
		recipient = value;
		selectRecipient(
			recipientType === 'user'
				? !$TeamAccessUsers.errors?.length && !$TeamAccessUsers.fetching
					? ($TeamAccessUsers.data?.users.nodes.find(
							(user) => user.email.toLowerCase() === value.trim().toLowerCase()
						)?.id ?? '')
					: ''
				: !accountLoading && !accountErrors?.length
					? (availableAccounts?.nodes.find((account) => accountLabel(account) === value)?.id ?? '')
					: ''
		);
	}

	function selectRecipient(id: string) {
		if (recipientID === id) return;
		recipientID = id;
		onrecipientchange?.(id);
	}

	async function loadUsers() {
		userErrors = [];
		userLoading = true;
		try {
			const result = await TeamAccessUsers.loadNextPage();
			userErrors = result.errors ?? [];
			if (!result.data && !userErrors.length) {
				userErrors = [{ message: 'Users could not be loaded. Try again.' }];
			}
		} catch (error) {
			userErrors = [{ message: error instanceof Error ? error.message : 'Unable to load users.' }];
		} finally {
			userLoading = false;
		}
	}

	async function loadAccounts(more = false) {
		const checkedTarget = target;
		const previous = more ? currentAccounts : null;
		const query =
			previous?.query ??
			(accountTeam === 'All teams'
				? new TeamAccessServiceAccountsStore()
				: new TeamAccessTeamServiceAccountsStore());
		const pending = {
			target: checkedTarget,
			query,
			data: previous?.data ?? null,
			loading: true,
			errors: [] as { message: string }[]
		};
		accounts = pending;
		selectRecipient('');
		try {
			const result = previous
				? await query.loadNextPage()
				: query instanceof TeamAccessTeamServiceAccountsStore
					? await query.fetch({ policy: 'NetworkOnly', variables: { team: accountTeam } })
					: await query.fetch({ policy: 'NetworkOnly' });
			if (accounts !== pending || target !== checkedTarget) return;
			const resultData = result.data;
			accounts = {
				...pending,
				loading: false,
				data: resultData
					? 'serviceAccounts' in resultData
						? resultData.serviceAccounts
						: resultData.team.serviceAccounts
					: null,
				errors: result.errors?.length
					? result.errors
					: !resultData
						? [{ message: 'Service accounts could not be loaded. Try again.' }]
						: []
			};
			updateRecipient(recipient);
		} catch (error) {
			if (accounts !== pending || target !== checkedTarget) return;
			accounts = {
				...pending,
				loading: false,
				errors: [
					{ message: error instanceof Error ? error.message : 'Unable to load service accounts.' }
				]
			};
		}
	}

	function changeTeam(value: string) {
		accountTeam = value;
		recipient = '';
		selectRecipient('');
		teamErrors = [];
		clearTimeout(searchTimer);
		const request = ++teamRequest;
		teamLoading = false;
		if (value === 'All teams' || value === team || teams.includes(value)) {
			void loadAccounts();
			return;
		}
		teamLoading = true;
		searchTimer = setTimeout(async () => {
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
<Select
	label="Recipient type"
	name="recipientType"
	value={recipientType}
	{disabled}
	onchange={(event) => {
		recipientType = event.currentTarget.value;
		recipient = '';
		selectRecipient('');
		if (recipientType === 'service-account' && accountTeam !== team) void loadAccounts();
	}}
>
	<option value="user">User</option>
	<option value="service-account">Service account</option>
</Select>
{#if recipientType === 'user'}
	<TextField
		label="User name or email"
		name="recipient"
		list={`${uid}-users`}
		value={recipient}
		{disabled}
		required
		autocomplete="off"
		oninput={(event) => updateRecipient(event.currentTarget.value)}
	/>
	<datalist id={`${uid}-users`}>
		{#each userMatches as user (user.id)}
			<option value={user.email}>{user.name} - {user.email}</option>
		{/each}
	</datalist>
	<GraphErrors errors={$TeamAccessUsers.errors} />
	<GraphErrors errors={userErrors} />
	{#if recipient && !userMatches.length}<BodyShort>No matching loaded users.</BodyShort>{/if}
	{#if $TeamAccessUsers.data?.users.pageInfo.hasNextPage}
		<Button
			type="button"
			variant="secondary"
			disabled={disabled || userLoading}
			loading={userLoading}
			onclick={loadUsers}
		>
			Load more users
		</Button>
	{/if}
{:else}
	<TextField
		label="Service account team"
		name="serviceAccountTeam"
		value={accountTeam}
		list={`${uid}-teams`}
		{disabled}
		required
		autocomplete="off"
		oninput={(event) => changeTeam(event.currentTarget.value)}
	/>
	<datalist id={`${uid}-teams`}>
		<option value={team}>{team}</option>
		<option value="All teams">All teams, including tenant service accounts</option>
		{#each teams.filter((slug) => slug !== team) as slug (slug)}
			<option value={slug}>{slug}</option>
		{/each}
	</datalist>
	<GraphErrors errors={teamErrors} />
	{#if teamLoading}<BodyShort role="status">Searching teams...</BodyShort>{/if}
	<TextField
		label="Service account name"
		name="recipient"
		value={recipient}
		list={`${uid}-accounts`}
		disabled={disabled || accountLoading || !availableAccounts}
		required
		autocomplete="off"
		oninput={(event) => updateRecipient(event.currentTarget.value)}
	/>
	<datalist id={`${uid}-accounts`}>
		{#each accountMatches as account (account.id)}
			<option value={accountLabel(account)}>{account.name}</option>
		{/each}
	</datalist>
	<GraphErrors errors={accountErrors} />
	{#if accountLoading}
		<BodyShort role="status">Loading service accounts...</BodyShort>
	{:else if accountErrors?.length}
		<Button type="button" variant="secondary" {disabled} onclick={() => loadAccounts()}>
			Retry service accounts
		</Button>
	{:else if availableAccounts}
		<BodyShort>
			Search the {availableAccounts.nodes.length} loaded service accounts by name.
			{#if availableAccounts.pageInfo.hasNextPage}Load more to widen the search.{/if}
		</BodyShort>
		{#if !accountMatches.length}<BodyShort>No matching loaded service accounts.</BodyShort>{/if}
	{/if}
	{#if availableAccounts?.pageInfo.hasNextPage}
		<Button
			type="button"
			variant="secondary"
			disabled={disabled || accountLoading}
			onclick={() => {
				if (!currentAccounts) {
					accounts = {
						target,
						query: TeamAccessTeamServiceAccounts,
						data: availableAccounts ?? null,
						loading: false,
						errors: []
					};
				}
				void loadAccounts(true);
			}}
		>
			Load more service accounts
		</Button>
	{/if}
{/if}
{#if recipientID}<BodyShort role="status">
		Selected recipient: <strong>{recipient}</strong>
	</BodyShort>{/if}
