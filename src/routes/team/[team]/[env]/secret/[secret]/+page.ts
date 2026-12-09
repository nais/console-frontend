import { load_Secret } from '$houdini';
import { loadActionAccess } from '#lib/domain/access/actionAccess.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { get } from 'svelte/store';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function load(event) {
	const MAX_RETRIES = 5;
	const RETRY_DELAY = 1500;

	const meta = await addPageMeta(event, {
		title: event.params.secret,
		docPath: '/services/secrets/'
	});

	const variables = {
		team: event.params.team,
		env: event.params.env,
		secret: event.params.secret
	};

	const secretName = event.params.secret.toLowerCase();
	for (let i = 0; i < MAX_RETRIES; i++) {
		const result = await load_Secret({ event, variables, blocking: true });
		const { data, errors } = get(result.Secret);
		const isSecretNotFound = errors?.some(
			(e) =>
				e.message.toLowerCase().includes('not found') &&
				e.message.toLowerCase().includes(secretName)
		);
		if (!isSecretNotFound || i === MAX_RETRIES - 1) {
			const id = data?.team.environment.secret.id;
			return {
				...meta,
				...result,
				secretAccess: await loadActionAccess(
					event,
					id ? { targetID: id } : undefined,
					['secrets.update', 'secrets.delete', 'secrets.read_values'],
					'on this secret'
				)
			};
		}
		await sleep(RETRY_DELAY);
	}
}
