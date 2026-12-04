import { JSDOM } from 'jsdom';
import { render } from 'svelte/server';
import { vi } from 'vitest';
import FieldChanges from './FieldChanges.svelte';
import ApplicationUpdatedActivityLogEntryText from './shared/texts/ApplicationUpdatedActivityLogEntryText.svelte';
import JobUpdatedActivityLogEntryText from './shared/texts/JobUpdatedActivityLogEntryText.svelte';
import type { ActivityLogEntry } from './shared/texts/types';

vi.mock('$app/env', () => ({ browser: false, building: false, dev: false }));
vi.mock('$app/environment', () => ({ browser: false, building: false }));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), invalidateAll: vi.fn() }));
vi.mock('$app/state', () => ({
	page: {
		url: new URL('https://console.example.com/team/nais/activity-log'),
		data: { tenantName: 'nais' }
	}
}));

describe('activity field changes', () => {
	test('keeps complete values under the appropriate change labels', async () => {
		const { body } = await render(FieldChanges, {
			props: {
				fields: [
					{ field: 'spec.image', oldValue: 'registry/app:old', newValue: 'registry/app:new' },
					{ field: 'metadata.labels.team', oldValue: null, newValue: 'nais' },
					{
						field: 'metadata.finalizers[0]',
						oldValue: 'naiserator.nais.io/finalizer',
						newValue: null
					},
					{ field: 'spec.unknown', oldValue: null, newValue: null },
					{ field: 'spec.message', oldValue: 'line one\nline two', newValue: '<literal text>' }
				]
			}
		});
		const document = new JSDOM(body).window.document;
		const fields = document.querySelectorAll('.field-changes > div');
		expect(fields[0].querySelector('dt')?.textContent).toBe('spec.image');
		expect(
			[...fields[0].querySelectorAll('dd dt .sr-only')].map((element) => element.textContent)
		).toEqual(['Before', 'After']);
		expect([...fields[0].querySelectorAll('dd dd')].map((element) => element.textContent)).toEqual([
			'registry/app:old',
			'registry/app:new'
		]);
		expect(
			[...fields[0].querySelectorAll('dt [aria-hidden]')].map((element) => element.textContent)
		).toEqual(['-', '+']);
		expect(fields[1].querySelector('dd dt .sr-only')?.textContent).toBe('Added');
		expect(fields[1].querySelector('dd dd')?.textContent).toBe('nais');
		expect(fields[2].querySelector('dd dt .sr-only')?.textContent).toBe('Removed');
		expect(fields[2].querySelector('dd dd')?.textContent).toBe('naiserator.nais.io/finalizer');
		expect(fields[3].querySelector('dd')?.textContent?.trim()).toBe('Changed');
		expect([...fields[4].querySelectorAll('dd dd')].map((element) => element.textContent)).toEqual([
			'line one\nline two',
			'<literal text>'
		]);
	});

	test.each([
		['', null, ['Removed'], ['Empty string']],
		[null, '', ['Added'], ['Empty string']],
		['', 'false', ['Before', 'After'], ['Empty string', 'false']],
		['0', '', ['Before', 'After'], ['0', 'Empty string']]
	])(
		'distinguishes empty strings from absence: %s to %s',
		async (oldValue, newValue, labels, values) => {
			const { body } = await render(FieldChanges, {
				props: { fields: [{ field: 'spec.value', oldValue, newValue }] }
			});
			const document = new JSDOM(body).window.document;
			expect(
				[...document.querySelectorAll('dd dt .sr-only')].map((element) => element.textContent)
			).toEqual(labels);
			expect([...document.querySelectorAll('dd dd')].map((element) => element.textContent)).toEqual(
				values
			);
		}
	);

	test('links complete HTTP(S) values, including removed URLs, without inferring other links', async () => {
		const oldUrl = 'https://github.com/nais/example/actions/runs/123';
		const newUrl = 'https://github.com/nais/example/actions/runs/456?attempt=2&check=true';
		const { body } = await render(FieldChanges, {
			props: {
				fields: [
					{ field: 'changed', oldValue: oldUrl, newValue: newUrl },
					{ field: 'removed', oldValue: oldUrl, newValue: null },
					{ field: 'added', oldValue: null, newValue: 'http://example.com/build' },
					{ field: 'embedded', newValue: `Build: ${newUrl}` },
					{ field: 'unsafe', newValue: 'javascript:alert(1)' },
					{ field: 'invalid', newValue: 'https://' },
					{ field: 'sha', newValue: 'f5bc049cbd' }
				]
			}
		});
		const document = new JSDOM(body).window.document;
		const links = [...document.querySelectorAll('a')];
		expect(links.map((link) => link.getAttribute('href'))).toEqual([
			oldUrl,
			newUrl,
			oldUrl,
			'http://example.com/build'
		]);
		expect(links.map((link) => link.textContent?.trim())).toEqual([
			oldUrl,
			newUrl,
			oldUrl,
			'http://example.com/build'
		]);
		expect(links.every((link) => link.rel.includes('noopener'))).toBe(true);
	});
});

const common = {
	id: 'update',
	actor: 'github-repo:nais/example',
	createdAt: new Date('2026-12-01T10:00:00Z'),
	environmentName: 'dev-gcp',
	message: 'Updated',
	resourceName: 'example',
	teamSlug: 'nais'
};
const fields = [{ field: 'spec.image', oldValue: 'old-image', newValue: 'new-image' }];
const application: ActivityLogEntry<'ApplicationUpdatedActivityLogEntry'> = {
	...common,
	__typename: 'ApplicationUpdatedActivityLogEntry',
	resourceType: 'APP',
	applicationUpdated: { changedFields: fields }
};
const job: ActivityLogEntry<'JobUpdatedActivityLogEntry'> = {
	...common,
	__typename: 'JobUpdatedActivityLogEntry',
	resourceType: 'JOB',
	jobUpdated: { changedFields: fields }
};

test.each(['full', 'sidebar'] as const)(
	'Application and Job updates keep details limited to full mode: %s',
	async (mode) => {
		const results = [
			await render(ApplicationUpdatedActivityLogEntryText, { props: { data: application, mode } }),
			await render(JobUpdatedActivityLogEntryText, { props: { data: job, mode } })
		];
		for (const { body } of results) {
			expect(body.includes('Updated fields')).toBe(mode === 'full');
			expect(body.includes('new-image')).toBe(mode === 'full');
			expect(body).toContain('github-repo:nais/example');
			expect(body).toContain('dev-gcp');
		}
	}
);

test('updates without changed fields do not show a disclosure', async () => {
	const results = [
		await render(ApplicationUpdatedActivityLogEntryText, {
			props: { data: { ...application, applicationUpdated: { changedFields: [] } }, mode: 'full' }
		}),
		await render(JobUpdatedActivityLogEntryText, {
			props: { data: { ...job, jobUpdated: { changedFields: [] } }, mode: 'full' }
		})
	];
	for (const { body } of results) expect(body).not.toContain('Updated fields');
});
