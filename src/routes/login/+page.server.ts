import { loginReturnPath } from '#lib/loginReturn.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => ({
	returnTo: loginReturnPath(url.searchParams.get('returnTo'), url.origin)
});
