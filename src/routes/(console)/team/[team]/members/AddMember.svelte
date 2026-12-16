<script lang="ts">
	import { PlusIcon } from '#lib/icons/index.js';
	import { Button, Detail, Modal, Select, TextField } from '#lib/shadcn/ui/index.js';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import { navigating } from '$app/state';
	import {
		AddMemberMembershipStore,
		AddMemberSuggestionsStore,
		AddMemberUserStore,
		graphql,
		UserSource
	} from '$houdini';
	import type {
		AddMemberMembership$input,
		AddMemberMembership$result
	} from '$houdini/artifacts/AddMemberMembership';
	import type { AddMemberSuggestions$result } from '$houdini/artifacts/AddMemberSuggestions';
	import type { Members$result } from '$houdini/artifacts/Members';
	import type { AddTeamMemberInput } from '$houdini/graphql/inputs';
	import { Popover } from 'bits-ui';
	import { DataSource } from 'houdini/runtime/types';
	import { onDestroy } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';

	const MEMBER_LOOKUP_BATCH_SIZE = 250;

	type MemberConnection = AddMemberMembership$result['team']['members'];

	interface Props {
		open: boolean;
		team: string;
		memberConnection?: Members$result['team']['members'];
		oncreated: () => void;
	}

	let { open = $bindable(), team, memberConnection, oncreated }: Props = $props();
	const uid = $props.id();
	const formId = `add-member-${uid}`;
	const emailId = `add-member-email-${uid}`;

	const create = graphql(`
		mutation CreateMemberMutation($input: AddTeamMemberInput!) {
			addTeamMember(input: $input) {
				member {
					role
					team {
						slug
					}
					user {
						id
					}
				}
			}
		}
	`);

	type Suggestions =
		| { status: 'idle' | 'searching' | 'failed' }
		| { status: 'ready'; edges: AddMemberSuggestions$result['users']['edges'] };

	let role: AddTeamMemberInput['role'] = $state('MEMBER');
	let email = $state('');
	let saving = $state(false);
	let errors = $state<{ message: string }[]>([]);
	let suggestions = $state.raw<Suggestions>({ status: 'idle' });
	let suggestionList = $state<HTMLUListElement>();
	const suggestionStatus = $derived.by(() => {
		switch (suggestions.status) {
			case 'idle':
				return '';
			case 'searching':
				return 'Searching for users...';
			case 'failed':
				return 'Could not load suggestions. You can still enter the full email address.';
			case 'ready': {
				const count = suggestions.edges.length;
				if (!count) return 'No matching suggestions.';
				return count === 1 ? '1 suggestion.' : `${count} suggestions.`;
			}
		}
	});
	let searchTimer: ReturnType<typeof setTimeout> | undefined;
	let searchRequest = 0;
	let membership: Promise<Set<string> | undefined> | undefined;
	let destroyed = false;
	onDestroy(() => {
		destroyed = true;
		clearTimeout(searchTimer);
	});

	function clearSuggestions() {
		clearTimeout(searchTimer);
		searchRequest++;
		suggestions = { status: 'idle' };
	}

	const isActive = () => !destroyed && open;

	function addMemberIds(ids: Set<string>, edges?: MemberConnection['edges']) {
		if (!Array.isArray(edges)) return false;
		for (const edge of edges) {
			const id = edge?.node?.user?.id;
			if (typeof id !== 'string' || !id) return false;
			ids.add(id);
		}
		return true;
	}

	async function loadMemberIds(): Promise<Set<string> | undefined> {
		const pageInfo = memberConnection?.pageInfo;
		const knownTotal = pageInfo?.totalCount;
		const existing = new Set<string>();
		if (
			pageInfo?.hasPreviousPage === false &&
			pageInfo.hasNextPage === false &&
			addMemberIds(existing, memberConnection?.edges) &&
			existing.size === knownTotal
		) {
			return existing;
		}
		if (knownTotal === undefined || !Number.isSafeInteger(knownTotal) || knownTotal < 1) return;

		const first = Math.min(knownTotal, MEMBER_LOOKUP_BATCH_SIZE);
		const store = new AddMemberMembershipStore();
		const unsubscribe = store.subscribe(() => {});
		const ids = new Set<string>();
		const cursors = new SvelteSet<string>();
		let after: string | null = null;
		let totalCount: number | undefined;
		try {
			while (isActive()) {
				const variables: AddMemberMembership$input = { team, first, after };
				const result = await store.fetch({ policy: 'NoCache', variables });
				if (!isActive()) return;

				const connection = result.data?.team?.members;
				const page = connection?.pageInfo;
				const previousSize = ids.size;
				if (
					result.source !== DataSource.Network ||
					result.errors?.length ||
					result.partial ||
					result.data?.team?.slug !== team ||
					!page ||
					!Number.isSafeInteger(page.totalCount) ||
					page.hasPreviousPage !== (after !== null) ||
					!addMemberIds(ids, connection?.edges)
				) {
					throw new Error('The API did not return a valid member page.');
				}

				totalCount ??= page.totalCount;
				if (page.totalCount !== totalCount) break;
				if (page.hasNextPage === false && ids.size === totalCount) return ids;
				if (
					page.hasNextPage !== true ||
					ids.size >= totalCount ||
					ids.size === previousSize ||
					!page.endCursor ||
					cursors.has(page.endCursor)
				) {
					break;
				}
				after = page.endCursor;
				cursors.add(page.endCursor);
			}
			if (isActive()) throw new Error('The API did not return a complete member list.');
		} catch (error) {
			if (isActive()) console.error('Unable to load member IDs for suggestions:', error);
		} finally {
			unsubscribe();
		}
	}

	async function findSuggestions(query: string, request: number) {
		const isCurrent = () => request === searchRequest && isActive();
		if (!isCurrent()) return;
		suggestions = { status: 'searching' };
		membership ??= loadMemberIds();
		const store = new AddMemberSuggestionsStore();
		const unsubscribe = store.subscribe(() => {});
		try {
			const result = await store
				.fetch({ policy: 'NoCache', variables: { query } })
				.finally(unsubscribe);
			if (!isCurrent()) return;
			const edges = result.data?.users?.edges;
			if (result.errors?.length || !edges) {
				suggestions = { status: 'failed' };
				return;
			}
			const ids = await membership;
			if (isCurrent()) {
				suggestions = {
					status: 'ready',
					edges: ids ? edges.filter(({ node }) => !ids.has(node.id)) : edges
				};
			}
		} catch (error) {
			if (!isCurrent()) return;
			console.error('Unable to load user suggestions:', error);
			suggestions = { status: 'failed' };
		}
	}

	const clearErrors = () => (errors = []);

	function searchInput(event: Event & { currentTarget: HTMLInputElement }) {
		clearErrors();
		const previousQuery = email.trim();
		email = event.currentTarget.value;
		const query = email.trim();
		if (query === previousQuery) return;
		clearSuggestions();
		if (query.length < 3) return;
		const request = searchRequest;
		searchTimer = setTimeout(() => void findSuggestions(query, request), 300);
	}

	function dismissSuggestions() {
		clearSuggestions();
		document.getElementById(emailId)?.focus();
	}

	function navigateSuggestions(event: KeyboardEvent) {
		if (event.isComposing || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
		const buttons = suggestionList?.querySelectorAll('button');
		if (!buttons?.length) return;

		event.preventDefault();
		const current = Array.from(buttons).findIndex((button) => button === event.currentTarget);
		const down = event.key === 'ArrowDown';
		const next = current === -1 ? (down ? 0 : buttons.length - 1) : current + (down ? 1 : -1);
		buttons[next]?.focus();
	}

	function selectSuggestion(address: string) {
		email = address;
		clearErrors();
		dismissSuggestions();
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (saving || !isActive()) return;
		const address = email.trim();
		const selectedRole = role;
		saving = true;
		clearSuggestions();
		clearErrors();

		const lookupFailed = {
			message: 'Could not verify the email address. Check the address and try again.'
		};
		const unconfirmed = {
			message: 'Could not confirm that the member was added. Check the member list before retrying.'
		};
		let failure = lookupFailed;
		try {
			const store = new AddMemberUserStore();
			const unsubscribe = store.subscribe(() => {});
			const lookup = await store
				.fetch({ policy: 'NoCache', variables: { email: address } })
				.finally(unsubscribe);
			if (!isActive()) return;
			const user = lookup.data?.user;
			if (
				lookup.source !== DataSource.Network ||
				lookup.errors?.length ||
				!user?.id ||
				!user.email ||
				user.source === undefined
			) {
				errors = [lookupFailed, ...(lookup.errors ?? [])];
				return;
			}
			if (user.source !== UserSource.TENANT) {
				errors = [
					{ message: 'Only tenant users can be added here. Enter a tenant email address.' }
				];
				return;
			}

			let completion = navigating.complete;
			while (completion && isActive() && !navigating.willUnload) {
				await Promise.allSettled([completion]);
				if (navigating.complete === completion) break;
				completion = navigating.complete;
			}
			if (!isActive()) return;
			if (navigating.willUnload) {
				errors = [{ message: 'The page is navigating away. If you stay here, submit again.' }];
				return;
			}
			failure = unconfirmed;
			const input: AddTeamMemberInput = {
				role: selectedRole,
				teamSlug: team,
				userEmail: user.email
			};
			const result = await create.mutate({ input });
			if (!isActive()) return;
			const member = result.data?.addTeamMember?.member;
			if (
				result.errors?.length ||
				member?.team?.slug !== input.teamSlug ||
				member.user?.id !== user.id ||
				member.role !== input.role
			) {
				errors = [unconfirmed, ...(result.errors ?? [])];
				return;
			}
		} catch (error) {
			if (isActive()) {
				console.error(failure.message, error);
				errors = [failure];
			}
			return;
		} finally {
			if (!destroyed) saving = false;
		}
		open = false;
		oncreated();
	}
</script>

<Modal bind:open header="Add Member to {team}" onBeforeClose={() => !saving}>
	<GraphErrors {errors} />
	<form id={formId} onsubmit={submit} class="wrapper">
		<p>Team members are given access to the team's GCP projects, Grafana, and other services.</p>
		<div
			onfocusout={({ currentTarget, relatedTarget }) => {
				if (relatedTarget instanceof Node && !currentTarget.contains(relatedTarget)) {
					clearSuggestions();
				}
			}}
		>
			<TextField
				id={emailId}
				label="Email"
				description="Enter an email address, or type at least 3 characters to search by name or email. Use the up and down arrow keys to browse suggestions."
				type="email"
				required
				disabled={saving}
				value={email}
				oninput={searchInput}
				onkeydown={navigateSuggestions}
			/>
			<div class="sr-only" role="status">{suggestionStatus}</div>
			{#if suggestions.status !== 'idle'}
				<Popover.Root
					open
					onOpenChange={(isOpen) => {
						if (!isOpen) clearSuggestions();
					}}
				>
					<Popover.Content
						class="member-suggestion-overlay"
						role="group"
						aria-label="Directory search"
						customAnchor={`#${emailId}`}
						strategy="fixed"
						align="start"
						sideOffset={4}
						hideWhenDetached
						trapFocus={false}
						onOpenAutoFocus={(event) => event.preventDefault()}
						onCloseAutoFocus={(event) => event.preventDefault()}
						onEscapeKeydown={(event) => {
							event.preventDefault();
							dismissSuggestions();
						}}
					>
						<div aria-hidden="true"><Detail>{suggestionStatus}</Detail></div>
						{#if suggestions.status === 'ready' && suggestions.edges.length}
							<ul bind:this={suggestionList} class="suggestions" aria-label="User suggestions">
								{#each suggestions.edges as { node } (node.id)}
									<li>
										<Button
											type="button"
											variant="tertiary"
											size="small"
											class="member-suggestion"
											onclick={() => selectSuggestion(node.email)}
											onkeydown={navigateSuggestions}
										>
											<span>{node.name} ({node.email})</span>
										</Button>
									</li>
								{/each}
							</ul>
						{/if}
					</Popover.Content>
				</Popover.Root>
			{/if}
		</div>
		<Select
			label="Role"
			style="width:150px"
			bind:value={role}
			disabled={saving}
			onchange={clearErrors}
		>
			<option value="OWNER">Owner</option>
			<option value="MEMBER">Member</option>
		</Select>
		<Detail>
			{#if role === 'OWNER'}
				Full access including member administration
			{:else}
				Can modify resources and view secrets
			{/if}
		</Detail>
	</form>

	{#snippet footer()}
		<Button type="submit" form={formId} loading={saving} icon={PlusIcon}>Add member</Button>
		<Button type="button" variant="tertiary" disabled={saving} onclick={() => (open = false)}>
			Cancel
		</Button>
	{/snippet}
</Modal>

<style>
	.wrapper {
		display: flex;
		flex-direction: column;
		gap: var(--nais-space-8);
	}

	:global(.member-suggestion-overlay) {
		z-index: 50;
		inline-size: var(--bits-popover-anchor-width);
		max-inline-size: var(
			--bits-popover-content-available-width,
			calc(100vw - var(--nais-space-32))
		);
		max-block-size: min(9rem, 30dvh, var(--bits-popover-content-available-height, 30dvh));
		padding: var(--nais-space-4);
		border: var(--sh-border-width) solid var(--border);
		border-radius: var(--radius);
		background: var(--popover);
		color: var(--popover-foreground);
		box-shadow: var(--sh-shadow-lg);
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	.suggestions {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.suggestions :global(.member-suggestion) {
		width: 100%;
		height: auto;
		min-height: var(--nais-space-32);
		justify-content: flex-start;
		text-align: left;
		white-space: normal;
		overflow-wrap: anywhere;
	}
</style>
