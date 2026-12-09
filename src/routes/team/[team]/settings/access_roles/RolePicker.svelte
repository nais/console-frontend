<script lang="ts">
	import AssignmentCombobox from './AssignmentCombobox.svelte';

	type Role = {
		id: string;
		name: string;
		description: string;
		category: string;
		permissions: readonly string[];
		disabled?: boolean;
	};
	let {
		roles,
		value,
		disabled,
		onselect
	}: {
		roles: readonly Role[];
		value: string;
		disabled: boolean;
		onselect: (id: string) => void;
	} = $props();

	const categoryLabels: Record<string, string> = {
		TEAM_ACCESS: 'Team access',
		RESOURCE_ACCESS: 'Resource access',
		CREDENTIALS_AND_AUTOMATION: 'Credentials and automation',
		ADMINISTRATION: 'Administration',
		CUSTOM: 'Custom roles',
		MANAGED_BY_NAIS: 'Managed by Nais'
	};
	const categoryOrder = Object.keys(categoryLabels);
	let search = $state<string | null>(null);
	const selected = $derived(roles.find((role) => role.id === value));
	const options = $derived.by(() => {
		const term = search?.trim().toLowerCase();
		return roles
			.filter(
				(role) =>
					!term ||
					[role.name, role.description, ...role.permissions].some((text) =>
						text.toLowerCase().includes(term)
					)
			)
			.sort((a, b) => order(a.category) - order(b.category))
			.map((role) => ({
				id: role.id,
				label: `${role.name}${role.disabled ? ' (permission required)' : ''}`,
				group: categoryLabels[role.category] ?? role.category,
				details: role.description,
				disabled: role.disabled
			}));
	});

	function order(category: string) {
		const index = categoryOrder.indexOf(category);
		return index < 0 ? categoryOrder.length : index;
	}
</script>

<AssignmentCombobox
	label="Choose a role"
	listLabel="Available roles"
	placeholder="Search roles or permissions"
	query={search ?? selected?.name ?? ''}
	{value}
	{options}
	{disabled}
	preview
	status={options.length ? undefined : 'No matching roles.'}
	onopenchange={(open) => {
		if (!open) search = null;
	}}
	onquery={(query) => (search = query)}
	onselect={(id) => {
		if (options.some((option) => option.id === id && !option.disabled)) onselect(id);
	}}
/>
