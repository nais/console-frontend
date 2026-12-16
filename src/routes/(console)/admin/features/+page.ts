import { addPageMeta } from '#lib/utils/pageMeta.js';
import type { PageLoad } from './$types';

export const load: PageLoad = (event) => addPageMeta(event, { title: 'Features' });
