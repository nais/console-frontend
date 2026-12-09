import { graphql } from '$houdini';
import { requirePostgresAccess } from '#lib/domain/postgres/access.server.js';
import {
	backupRetentionError,
	parseBackupRetention
} from '#lib/domain/postgres/backupRetention.js';
import {
	configurationErrors,
	changedExtensions,
	extensionSelectionError,
	formExtensions,
	formString,
	postgresConfiguration,
	resourceInput,
	quantityInUnits,
	withoutUnchangedStorage
} from '#lib/domain/postgres/forms.js';
import { fail, redirect } from '@sveltejs/kit';
import type { Actions } from './$types';

const mutation = graphql(`
	mutation UpdatePostgres($input: UpdatePostgresInput!) {
		updatePostgres(input: $input) {
			postgres {
				id
				name
				highAvailability
				autoExplain
				backupRetentionDays
				extensions
				resources {
					cpu
					memory
					diskSize
				}
			}
		}
	}
`);

const resourcesQuery = graphql(`
	query PostgresUpdateResources($team: Slug!, $env: String!, $name: String!) {
		team(slug: $team) {
			environment(name: $env) {
				environment {
					availableValues {
						postgresExtensions {
							values
						}
					}
				}
				postgres(name: $name) {
					extensions
					backupRetentionDays
					resources {
						diskSize
					}
				}
			}
		}
	}
`);

export const actions = {
	default: async (event) => {
		await requirePostgresAccess(event, event.params.team);
		const data = await event.request.formData();
		const values = {
			...postgresConfiguration(data),
			autoExplain: data.has('autoExplainPresent') ? data.get('autoExplain') === 'on' : undefined,
			initialAutoExplain: data.has('initialAutoExplain')
				? data.get('initialAutoExplain') === 'true'
				: undefined,
			backupRetentionDays: formString(data, 'backupRetentionDays'),
			extensions: formExtensions(data),
			initialExtensions: formExtensions(data, 'initialExtensions')
		};
		const current = await resourcesQuery.fetch({
			event,
			variables: { team: event.params.team, env: event.params.env, name: event.params.postgres },
			policy: 'NetworkOnly'
		});
		if (current.errors?.length || !current.data) {
			return fail(500, {
				...values,
				errors: {},
				error: current.errors?.length
					? current.errors.map((item) => item.message).join('. ')
					: 'Could not verify current Postgres configuration. Please try again.'
			});
		}
		const changes = withoutUnchangedStorage(
			values,
			quantityInUnits(current.data.team.environment.postgres.resources.diskSize, 'GiB')
		);
		const errors = configurationErrors(changes);
		const extensions = changedExtensions(
			values.extensions,
			values.initialExtensions ?? current.data.team.environment.postgres.extensions
		);
		const retentionError = backupRetentionError(values.backupRetentionDays);
		if (retentionError) return fail(400, { ...values, errors, error: retentionError });
		const requestedRetention = parseBackupRetention(values.backupRetentionDays);
		const backupRetentionDays =
			requestedRetention === current.data.team.environment.postgres.backupRetentionDays
				? undefined
				: requestedRetention;
		const extensionError = extensionSelectionError(
			extensions,
			current.data.team.environment.environment.availableValues.postgresExtensions.values,
			current.data.team.environment.postgres.extensions
		);
		if (extensionError) return fail(400, { ...values, errors, error: extensionError });
		if (Object.keys(errors).length)
			return fail(400, { ...values, errors, error: 'Check the resource fields below.' });
		const result = await mutation.mutate(
			{
				input: {
					name: event.params.postgres,
					teamSlug: event.params.team,
					environmentName: event.params.env,
					...resourceInput(changes),
					autoExplain:
						values.autoExplain === values.initialAutoExplain ? undefined : values.autoExplain,
					extensions,
					backupRetentionDays
				}
			},
			{ event }
		);
		if (result.errors?.length) {
			return fail(400, {
				...values,
				errors,
				error: result.errors.map((item) => item.message).join('. ')
			});
		}
		if (!result.data) {
			return fail(500, {
				...values,
				errors,
				error: 'Could not update Postgres. Please try again.'
			});
		}
		redirect(
			303,
			`/team/${event.params.team}/${event.params.env}/postgres/${event.params.postgres}`
		);
	}
} satisfies Actions;
