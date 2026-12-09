import { mount, tick, unmount, type ComponentProps } from 'svelte';
import { afterEach, expect, test, vi } from 'vitest';
import GrantPage from './+page.svelte';

vi.mock('../teamGrant', () => ({ grantPath: vi.fn() }));

type Props = ComponentProps<typeof GrantPage>;
let component: ReturnType<typeof GrantPage> | undefined;

afterEach(async () => {
	if (component) await unmount(component);
	component = undefined;
	document.body.replaceChildren();
});

async function renderGrant(
	condition: string | null,
	audience: Props['data']['grant']['audience'] = null,
	assignmentSource: Props['data']['grant']['assignmentSource'] = 'DIRECT'
) {
	const data = {
		teamSlug: 'example',
		grant: {
			id: 'grant-id',
			audience,
			condition,
			createdAt: new Date('2026-01-01T10:00:00Z'),
			expiresAt: null,
			revokedAt: null,
			managed: assignmentSource !== 'DIRECT',
			assignmentSource
		},
		role: null,
		recipient: null,
		status: 'Active',
		canEdit: false
	} as Props['data'];
	component = mount(GrantPage, {
		target: document.body,
		props: { data, params: { team: 'example', grantID: 'grant-id' } }
	});
	await tick();
}

test('highlights CEL as code without interpreting expression text as HTML', async () => {
	const expression = 'resource.environment == "dev" && resource.name != "<img>"';
	await renderGrant(expression);

	const code = document.querySelector('pre[data-language="cel"] code');
	expect(code?.textContent).toBe(expression);
	expect([...code!.querySelectorAll('.hljs-string')].map((token) => token.textContent)).toEqual([
		'"dev"',
		'"<img>"'
	]);
	expect(code?.querySelector('img')).toBeNull();
});

test('does not render a code block for an unconditional grant', async () => {
	await renderGrant(null);

	expect(document.body.textContent).toContain('No condition');
	expect(document.querySelector('pre[data-language="cel"]')).toBeNull();
});

test('identifies the team owners assignment and its membership source', async () => {
	await renderGrant(null, 'TEAM_OWNERS', 'TEAM_MEMBERSHIP');

	expect(document.querySelector('dd')?.textContent?.trim()).toBe('Team owners');
	expect(document.body.textContent).toContain('From team membership');
});
