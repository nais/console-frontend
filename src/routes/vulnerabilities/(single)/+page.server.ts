import { base as consoleBase } from '$app/paths';
import { fail, redirect } from '@sveltejs/kit';
import type { Actions } from './$types';

export const actions: Actions = {
	search: async ({ request }) => {
		const data = await request.formData();
		const cve = data.get('cve');
		const normalizedCve = typeof cve === 'string' ? cve.trim() : '';

		if (!normalizedCve) {
			return fail(400, { success: false, error: 'Please enter a CVE ID' });
		}

		const query = data.get('myTeams') === 'true' ? '?myTeams=true' : '';
		redirect(303, consoleBase + `/vulnerabilities/${encodeURIComponent(normalizedCve)}${query}`);
	}
};
