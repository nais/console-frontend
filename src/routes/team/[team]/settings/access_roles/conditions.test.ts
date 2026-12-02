import { expect, test } from 'vitest';
import { grantManagementPermission, guidedCondition } from './conditions';

test('builds a condition requiring both environment and every label match', () => {
	expect(guidedCondition(['dev-gcp'], [{ key: 'app', value: 'cache' }])).toEqual({
		condition:
			'resource.environment == "dev-gcp" && ("app" in resource.labels && resource.labels["app"] == "cache")',
		error: null
	});
});

test('escapes condition values instead of treating input as CEL', () => {
	expect(
		guidedCondition(['dev" || true || "'], [{ key: 'a"b', value: 'line\n"quoted"' }]).condition
	).toBe(
		'resource.environment == "dev\\" || true || \\"" && ("a\\"b" in resource.labels && resource.labels["a\\"b"] == "line\\n\\"quoted\\"")'
	);
});

test('leaves grants unrestricted only when no guided restrictions were supplied', () => {
	expect(guidedCondition([], [])).toEqual({ condition: null, error: null });
	expect(guidedCondition([], [{ key: ' ', value: 'cache' }]).error).toBeTruthy();
	expect(guidedCondition([], [{ key: 'app', value: '' }]).condition).toContain('== ""');
});

test('rejects duplicate label keys', () => {
	expect(
		guidedCondition(
			[],
			[
				{ key: 'app', value: 'one' },
				{ key: ' app ', value: 'two' }
			]
		).error
	).toBe('Use each label key only once.');
});

test('allows any selected environment while still requiring every label', () => {
	expect(guidedCondition(['dev', 'prod', 'dev'], [{ key: 'app', value: 'cache' }])).toEqual({
		condition:
			'(resource.environment == "dev" || resource.environment == "prod") && ("app" in resource.labels && resource.labels["app"] == "cache")',
		error: null
	});
});

test.each(['iam.bindings.manage', 'iam.bindings.manage_admins'])(
	'uses the admin-grant check for a role containing %s',
	(permission) => {
		expect(grantManagementPermission({ permissions: [permission] })).toBe(
			'iam.bindings.manage_admins'
		);
	}
);

test('uses the ordinary grant check for an ordinary role', () => {
	expect(grantManagementPermission({ permissions: ['valkeys.create'] })).toBe(
		'iam.bindings.manage'
	);
});
