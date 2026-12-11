import { base as consoleBase } from '$app/paths';
export interface TenantNavigationItem {
	href: string;
	label: string;
	active: boolean;
	error?: string;
}

const links = [
	{ href: consoleBase + '/vulnerabilities', label: 'Vulnerabilities' },
	{ href: consoleBase + '/cost', label: 'Cost' },
	{ href: consoleBase + '/utilization', label: 'Utilization' },
	{ href: consoleBase + '/activity-log', label: 'Activity Log' }
];

export function tenantNavigation(
	pathname: string,
	isAdmin = false,
	reconcilerErrors = false
): TenantNavigationItem[] {
	return [
		...links,
		...(isAdmin
			? [
					{
						href: consoleBase + '/admin',
						label: 'Admin',
						...(reconcilerErrors ? { error: 'Reconcilers have errors' } : {})
					}
				]
			: [])
	].map((item) => ({
		...item,
		active: pathname === item.href || (item.href !== '/' && pathname.startsWith(`${item.href}/`))
	}));
}
