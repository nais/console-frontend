import { reconcilerWarningContext } from '#lib/reconcilerStatus.js';
import { UserInfoStore } from '$houdini';
import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { vi } from 'vitest';
import type { LayoutProps } from './$types';
import AdminLayout from './+layout.svelte';

vi.mock('$app/environment', () => ({ browser: false, building: false }));
vi.mock('$app/env', () => ({ browser: false, dev: false }));
vi.mock('$app/paths', () => ({ resolve: (path: string) => path }));

vi.mock('$app/state', () => ({
	page: {
		url: new URL('http://localhost/admin'),
		params: {},
		route: { id: '/(console)/admin' },
		data: { meta: { title: 'Administration' } }
	}
}));

function data(): LayoutProps['data'] {
	return {
		legacyDeployDisabled: false,
		tenantName: 'test',
		githubOrganization: 'test',
		theme: 'light',
		holidaySeason: false,
		holidayThemeDisabled: false,
		userAgent: '',
		isAdmin: true,
		UserInfo: new UserInfoStore(),
		reconcilerStatus: { owner: null, confirmed: null, error: null },
		meta: {}
	};
}

test.each([false, true])(
	'shows the error indicator only on the Reconcilers tab (warning: %s)',
	async (warning) => {
		const { body } = await render(AdminLayout, {
			context: new Map([[reconcilerWarningContext, () => warning]]),
			props: {
				data: data(),
				params: {},
				children: createRawSnippet(() => ({ render: () => '<div></div>' }))
			}
		});
		const reconcilerLink = body.match(/<a[^>]*href="\/admin\/reconcilers"[\s\S]*?<\/a>/)?.[0];
		expect(reconcilerLink).toBeDefined();
		if (warning) {
			expect(reconcilerLink).toContain('aria-label="Reconcilers have errors"');
			expect(body.match(/aria-label="Reconcilers have errors"/g)).toHaveLength(1);
		} else {
			expect(body).not.toContain('aria-label="Reconcilers have errors"');
		}
	}
);
