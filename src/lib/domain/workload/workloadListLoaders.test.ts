import { load as loadApplications } from '../../../routes/(console)/team/[team]/applications/+page.js';
import { load as loadJobs } from '../../../routes/(console)/team/[team]/jobs/+page.js';

const { applications, jobs } = vi.hoisted(() => ({
	applications: vi.fn(async () => ({})),
	jobs: vi.fn(async () => ({}))
}));

vi.mock('$houdini', async () => ({
	...(await import('$houdini/graphql/enums')),
	load_Applications: applications,
	load_Jobs: jobs
}));
vi.mock('#lib/utils/pageMeta.js', () => ({ addPageMeta: vi.fn(async () => ({})) }));
vi.mock('$app/state', () => ({ page: {} }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));

function loadWithQuery<Event>(load: (event: Event) => Promise<{ pageSize: number }>) {
	return (search: string) =>
		load({
			params: { team: 'example' },
			url: new URL(search, 'https://console.example.com/')
		} as Event);
}

test.each([
	{ name: 'Applications', load: loadWithQuery(loadApplications), query: applications },
	{ name: 'Jobs', load: loadWithQuery(loadJobs), query: jobs }
])('$name loads the selected page size in both directions', async ({ load, query }) => {
	expect((await load('?pageSize=50&after=next')).pageSize).toBe(50);
	expect(query).toHaveBeenLastCalledWith(
		expect.objectContaining({ variables: expect.objectContaining({ first: 50, after: 'next' }) })
	);

	await load('?pageSize=50&before=previous');
	expect(query).toHaveBeenLastCalledWith(
		expect.objectContaining({
			variables: expect.objectContaining({ last: 50, before: 'previous' })
		})
	);

	expect((await load('?pageSize=500')).pageSize).toBe(25);
	expect(query).toHaveBeenLastCalledWith(
		expect.objectContaining({ variables: expect.objectContaining({ first: 25 }) })
	);
});
