// See https://kit.svelte.dev/docs/types#app

import type { RouteId } from '$app/types';
import type { TagProps } from '#lib/shadcn/ui/index.js';

// for information about these interfaces
declare global {
	namespace App {
		interface Error {
			docPath?: string;
		}
		interface Locals {
			tenantName: string;
			githubOrganization: string;
			user?: { id: string } | null;
			requestStartedAt?: number;
			serverErrorLogged?: true;
		}
		interface PageData {
			meta: {
				title: string;
				pageHeaderTitle?: string;
				breadcrumbs?: { label: string; href?: RouteId }[];
				tag?: {
					label: string;
					variant: TagProps['variant'];
				};
				docPath?: string;
			};
		}
		interface LayoutData {
			meta: {
				title?: string;
				pageHeaderTitle?: string;
				breadcrumbs?: { label: string; href?: RouteId }[];
				tag?: {
					label: string;
					variant: TagProps['variant'];
				};
				docPath?: string;
			};
		}
		// interface Platform {}
		interface PageState {
			modalHref?: string;
			workloadSearchSubmission?: true;
			showMessage?: { id: string; type: 'success' | 'error'; text: string; target?: string }[];
		}

		interface GraphQLErrorExtensions {
			code?: string;
		}
	}
}

export {};
