import { expect, test } from '@playwright/test';

for (const operation of ['Applications', 'Jobs']) {
	test(`${operation} keep draft search separate from the URL across navigation`, async ({
		page,
		context
	}, testInfo) => {
		const path = `/team/test/${operation.toLowerCase()}`;
		await context.addCookies([
			{ name: 'session', value: 'valid', url: testInfo.project.use.baseURL }
		]);

		const queries: Record<string, unknown>[] = [];
		page.on('request', (request) => {
			if (new URL(request.url()).pathname !== '/graphql' || request.method() !== 'POST') return;
			const payload = request.postDataJSON();
			if (payload.operationName === operation) queries.push(payload.variables);
		});

		const search = page.getByRole('textbox', { name: `Search ${operation.toLowerCase()}` });
		const rows = page.getByRole('region', { name: operation, exact: true }).getByRole('link');
		const next = page.getByRole('button', { name: 'Next page' });
		const previous = page.getByRole('button', { name: 'Previous page' });
		const dev = { environments: 'dev' };

		async function expectList(
			params: Record<string, string>,
			firstRow: string,
			draft = params.filter ?? ''
		) {
			await expect
				.poll(() => Object.fromEntries(new URL(page.url()).searchParams))
				.toEqual({ pageSize: '50', ...params });
			await expect(rows.first()).toHaveText(firstRow);
			await expect(search).toHaveValue(draft);
		}

		function expectQuery(params: Record<string, string>) {
			expect(queries.at(-1)).toEqual({
				team: 'test',
				orderBy: { field: 'ISSUES', direction: 'DESC' },
				filter: {
					name: params.filter ?? '',
					...(params.environments ? { environments: [params.environments] } : {})
				},
				...(params.before
					? { before: params.before, last: 50 }
					: { after: params.after ?? '', first: 50 })
			});
		}

		await page.goto(`${path}?pageSize=50`);
		await expectList({}, 'aardvark');
		const switcher = page.getByRole('button', { name: 'Select team', exact: true });
		await expect(async () => {
			await switcher.click({ timeout: 1000 });
			await expect(switcher).toHaveAttribute('aria-expanded', 'true', { timeout: 500 });
		}).toPass();
		await page.keyboard.press('Escape');

		await search.fill('alpha');
		await search.press('Enter');
		await expectList({ filter: 'alpha' }, 'alpha-prod');
		expectQuery({ filter: 'alpha' });

		await next.click();
		await expectList({ filter: 'alpha', after: '50' }, 'alpha-50');
		await search.fill('beta');
		await expectList({ filter: 'alpha', after: '50' }, 'alpha-50', 'beta');
		await next.click();
		await expectList({ filter: 'alpha', after: '100' }, 'alpha-100', 'beta');
		expectQuery({ filter: 'alpha', after: '100' });

		await page.getByRole('checkbox', { name: /^dev\b/ }).check();
		await expectList({ filter: 'alpha', ...dev }, 'alpha-1', 'beta');
		expectQuery({ filter: 'alpha', ...dev });
		await next.click();
		const filteredPageTwo = { filter: 'alpha', ...dev, after: '50' };
		await expectList(filteredPageTwo, 'alpha-51', 'beta');

		await search.press('Enter');
		await expectList({ filter: 'beta', ...dev }, 'beta');
		expectQuery({ filter: 'beta', ...dev });

		await page.goBack();
		await expectList(filteredPageTwo, 'alpha-51');
		await page.goForward();
		await expectList({ filter: 'beta', ...dev }, 'beta');
		await page.goBack();
		await expectList(filteredPageTwo, 'alpha-51');

		await previous.click();
		await expectList({ filter: 'alpha', ...dev, before: '51' }, 'alpha-1');
		expectQuery({ filter: 'alpha', ...dev, before: '51' });
		await page.getByRole('button', { name: 'Clear search' }).click();
		await expectList(dev, 'aardvark');
		expectQuery(dev);

		await search.fill('beta');
		const otherTeam = `/team/other/${operation.toLowerCase()}?pageSize=50&environments=dev`;
		await page.evaluate((href) => {
			const link = document.createElement('a');
			link.href = href;
			link.dataset.sveltekitPreloadData = 'off';
			link.textContent = 'Navigate to another team';
			document.body.prepend(link);
		}, otherTeam);
		const teamLink = page.getByRole('link', { name: 'Navigate to another team' });
		await teamLink.click();
		await expect(page).toHaveURL(otherTeam);
		await expect(teamLink).toBeAttached();
		await expect(rows.first()).toHaveAttribute('href', /^\/team\/other\//);
		await expect(search).toHaveValue('');
	});
}
