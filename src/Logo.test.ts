import { render } from 'svelte/server';
import Logo from './Logo.svelte';

test.each([undefined, false, true])(
	'renders the seasonal hat only when enabled (%s)',
	async (holiday) => {
		const { body } = await render(Logo, { props: { height: '22px', holiday } });

		expect(body.includes('href="/santa-hat.svg"')).toBe(holiday === true);
		expect(body.includes('overflow="visible"')).toBe(holiday === true);
		expect(body).toContain('viewBox="0 0 290 420"');
		expect(body).toContain('height="22px"');
		expect(body).toContain('fill="var(--brand-color)"');
		expect(body).toContain('aria-hidden="true"');
	}
);
