import { get, readable } from 'svelte/store';
import { beforeEach, expect, test, vi } from 'vitest';
import {
	CreateValkeyAvailabilityStore,
	load_CreateValkeyAvailability,
	load_CreateValkeyEnvironments,
	type CreateValkeyAvailability$result
} from '$houdini';
import { load } from './+page';
import { actions } from './+page.server';

const { mutate } = vi.hoisted(() => ({ mutate: vi.fn() }));

vi.mock('$app/env', () => ({ browser: false, dev: false }));
vi.mock('$app/environment', () => ({ browser: false, building: false }));
vi.mock('$houdini', async (importOriginal) => ({
	...(await importOriginal<typeof import('$houdini')>()),
	load_CreateValkeyAvailability: vi.fn(),
	load_CreateValkeyEnvironments: vi.fn(),
	graphql: () => ({ mutate })
}));
vi.mock('#lib/utils/pageMeta.js', () => ({
	addPageMeta: vi.fn().mockResolvedValue({})
}));

beforeEach(() => {
	vi.clearAllMocks();
});

function access(
	preview: boolean,
	availability: CreateValkeyAvailability$result['viewerAccess'][number]['availability']
) {
	const store = new CreateValkeyAvailabilityStore();
	return Object.assign(
		store,
		readable({
			...get(store),
			data: {
				me: { __typename: 'User', id: 'user-1' },
				viewerAccess: [{ preview, availability }]
			}
		})
	);
}

function event(viewerIsMember: boolean) {
	const partial: Partial<Parameters<typeof load>[0]> = {
		params: { team: 'my-team' },
		parent: vi.fn().mockResolvedValue({ viewerIsMember })
	};
	return partial as Parameters<typeof load>[0];
}

test.each(['AVAILABLE', 'UNAVAILABLE'] as const)(
	'preview %s preserves the create-page membership gate',
	async (availability) => {
		vi.mocked(load_CreateValkeyAvailability).mockResolvedValue({
			CreateValkeyAvailability: access(true, availability)
		});
		await expect(load(event(false))).rejects.toMatchObject({ status: 403 });
		expect(load_CreateValkeyEnvironments).not.toHaveBeenCalled();
	}
);

test.each(['AVAILABLE', 'NEEDS_INPUT'] as const)(
	'enforced %s lets a non-member open the form',
	async (availability) => {
		const currentEvent = event(false);
		const query = { CreateValkeyAvailability: access(false, availability) };
		vi.mocked(load_CreateValkeyAvailability).mockResolvedValue(query);
		const result = await load(currentEvent);
		expect(result.CreateValkeyAvailability).toBe(query.CreateValkeyAvailability);
		expect(load_CreateValkeyAvailability).toHaveBeenCalledExactlyOnceWith({
			event: currentEvent,
			variables: { team: 'my-team' },
			blocking: true
		});
	}
);

test('enforced unavailable denies opening the form directly', async () => {
	vi.mocked(load_CreateValkeyAvailability).mockResolvedValue({
		CreateValkeyAvailability: access(false, 'UNAVAILABLE')
	});
	await expect(load(event(true))).rejects.toMatchObject({ status: 403 });
	expect(load_CreateValkeyEnvironments).not.toHaveBeenCalled();
});

test('preflight errors do not fall back to legacy approval', async () => {
	const query = new CreateValkeyAvailabilityStore();
	vi.mocked(load_CreateValkeyAvailability).mockResolvedValue({
		CreateValkeyAvailability: Object.assign(
			query,
			readable({
				...get(query),
				errors: [{ message: 'Unavailable' }],
				data: null
			})
		)
	});
	await expect(load(event(true))).rejects.toMatchObject({ status: 503 });
});

test('mutation denials remain form errors and preserve submitted inputs', async () => {
	mutate.mockResolvedValue({
		errors: [{ message: 'You do not have permission to create this Valkey instance.' }]
	});
	const formData = new FormData();
	for (const [key, value] of Object.entries({
		name: 'cache',
		environment: 'prod-gcp',
		tier: 'HIGH_AVAILABILITY',
		memory: 'GB_1',
		version: 'V9_1'
	})) {
		formData.set(key, value);
	}
	const actionEvent = {
		params: { team: 'my-team' },
		request: new Request('http://localhost/team/my-team/valkey/create', {
			method: 'POST',
			body: formData
		})
	} as Parameters<typeof actions.default>[0];
	const result = await actions.default(actionEvent);
	expect(result).toMatchObject({
		status: 400,
		data: {
			success: false,
			name: 'cache',
			environment: 'prod-gcp',
			error: 'You do not have permission to create this Valkey instance.'
		}
	});
	expect(mutate).toHaveBeenCalledOnce();
});
