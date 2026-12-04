import { parseLocalDateTime } from '#lib/utils/localDateTime.js';
import { guidedCondition, type LabelMatch } from './conditions';
import type { RecipientGrantSnapshot } from './recipientGrants';

export type RoleAssignment = {
	roleID: string;
	conditionMode: 'none' | 'guided' | 'advanced';
	environments: string[];
	labels: LabelMatch[];
	advancedCondition: string;
	expiryMode: 'never' | 'at';
	localExpiry: string;
	timeZone: string;
};

export type AssignmentFields = {
	recipientType: string;
	recipientID: string;
	recipient: string;
	serviceAccountTeam: string;
	expectedRevision: string;
	assignments: RoleAssignment[];
};

export type AssignmentResult = AssignmentFields & {
	error: string;
	grantSnapshot?: RecipientGrantSnapshot;
};

export function newRoleAssignment(roleID: string): RoleAssignment {
	return {
		roleID,
		conditionMode: 'none',
		environments: [],
		labels: [],
		advancedCondition: '',
		expiryMode: 'never',
		localExpiry: '',
		timeZone: ''
	};
}

export function assignmentField(
	index: number,
	field: keyof Omit<RoleAssignment, 'roleID' | 'labels'> | 'labelKey' | 'labelValue'
) {
	return `assignment.${index}.${field}`;
}

export function readRoleAssignment(
	data: FormData,
	index: number,
	roleID: string
): RoleAssignment | null {
	const read = (field: Parameters<typeof assignmentField>[1]) => {
		const value = data.get(assignmentField(index, field));
		return typeof value === 'string' ? value : '';
	};
	const texts = (field: Parameters<typeof assignmentField>[1]) =>
		data
			.getAll(assignmentField(index, field))
			.filter((value): value is string => typeof value === 'string');
	const conditionMode = read('conditionMode');
	const expiryMode = read('expiryMode');
	const keys = texts('labelKey');
	const values = texts('labelValue');
	if (
		(conditionMode !== 'none' && conditionMode !== 'guided' && conditionMode !== 'advanced') ||
		(expiryMode !== 'never' && expiryMode !== 'at') ||
		texts('conditionMode').length !== 1 ||
		texts('expiryMode').length !== 1 ||
		keys.length !== values.length
	)
		return null;

	return {
		roleID,
		conditionMode,
		environments: texts('environments'),
		labels: keys.map((key, index) => ({ key, value: values[index] })),
		advancedCondition: read('advancedCondition'),
		expiryMode,
		localExpiry: read('localExpiry'),
		timeZone: read('timeZone')
	};
}

export function assignmentCondition(assignment: RoleAssignment) {
	if (assignment.conditionMode === 'none') return { condition: null, error: null };
	if (assignment.conditionMode === 'advanced') {
		const condition = assignment.advancedCondition.trim();
		return condition
			? { condition, error: null }
			: { condition: null, error: 'Enter a CEL condition or choose No restrictions.' };
	}
	const guided = guidedCondition(assignment.environments, assignment.labels);
	return guided.condition || guided.error
		? guided
		: { condition: null, error: 'Select an environment or add a label match.' };
}

export function assignmentExpiry(assignment: RoleAssignment, now = Date.now()) {
	if (assignment.expiryMode === 'never') return { expiresAt: null, error: null };
	if (!assignment.localExpiry) return { expiresAt: null, error: 'Enter an expiry date and time.' };
	if (!assignment.timeZone) return { expiresAt: null, error: 'An expiry time zone is required.' };
	try {
		const expiry = parseLocalDateTime(assignment.localExpiry, assignment.timeZone);
		if ('error' in expiry) {
			return {
				expiresAt: null,
				error:
					expiry.error === 'nonexistent'
						? 'This time does not exist due to a clock change. Choose another time.'
						: 'Enter a valid expiry date and time.'
			};
		}
		return expiry.instant.getTime() > now
			? { expiresAt: expiry.instant, error: null }
			: { expiresAt: null, error: 'Expiry must be in the future.' };
	} catch (error) {
		if (!(error instanceof RangeError)) throw error;
		return { expiresAt: null, error: 'The expiry time zone is invalid.' };
	}
}
