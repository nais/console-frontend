import {
	VulnerabilitySuppressionState,
	type VulnerabilitySuppressionState$options
} from '$houdini/graphql/enums';

export type SbomStatusIconIndicator = 'healthy' | 'processing' | 'warning' | 'no-sbom' | 'stale';

export function formatFixVersion(value: string | null | undefined): string | null {
	if (!value) return null;

	const trimmed = value.trim();
	if (!trimmed) return null;
	const minimumVersion = /^>=\s*(\d\S*)$/.exec(trimmed);
	if (minimumVersion) return `${minimumVersion[1]} or later`;
	if (/^(>=|<=|==|>|<|=)\s*/i.test(trimmed)) return trimmed;
	if (/^v?\d/.test(trimmed)) return `${trimmed.replace(/^v/i, '')} or later`;

	return trimmed;
}

export function sbomCoverageTier(coverage: number): 'success' | 'warning' | 'danger' {
	if (coverage >= 100) return 'success';
	if (coverage < 50) return 'danger';
	return 'warning';
}

export const workloadSuppressionStateLabels: Record<VulnerabilitySuppressionState$options, string> =
	{
		NOT_AFFECTED: 'Not Affected',
		FALSE_POSITIVE: 'False Positive',
		ACCEPTED_RISK: 'Accepted Risk'
	};

export const workloadSuppressionStateOptions: Array<{
	value: VulnerabilitySuppressionState$options | '';
	text: string;
}> = [
	{ value: '', text: 'Suppress Reason' },
	{ value: VulnerabilitySuppressionState.NOT_AFFECTED, text: 'Not Affected' },
	{ value: VulnerabilitySuppressionState.FALSE_POSITIVE, text: 'False Positive' },
	{ value: VulnerabilitySuppressionState.ACCEPTED_RISK, text: 'Accepted Risk' }
];
