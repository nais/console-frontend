import type { Component } from 'svelte';

// Resource icons (same "shapes" you use elsewhere)
import {
	BranchingIcon,
	BriefcaseClockIcon,
	CogIcon,
	FileTextIcon,
	PackageIcon,
	PadlockLockedIcon,
	PersonGroupIcon,
	RobotIcon,
	RocketIcon,
	TerminalIcon,
	UserRound,
	VirusIcon,
	Webhook
} from '#lib/icons/index.js';

import KafkaIcon from '#lib/icons/KafkaIcon.svelte';
import OpenSearchIcon from '#lib/icons/OpenSearchIcon.svelte';
import PostgreSQLIcon from '#lib/icons/PostgreSQLIcon.svelte';
import UnleashIcon from '#lib/icons/UnleashIcon.svelte';
import ValkeyIcon from '#lib/icons/ValkeyIcon.svelte';

/**
 * ICON SHAPES (what is operated on)
 * Keep this aligned with Icon.svelte's mental model:
 * - Applications → PackageIcon
 * - Jobs → BriefcaseClockIcon
 * - Secrets → PadlockLockedIcon
 * - Repositories → BranchingIcon
 * - Team/Members → PersonGroupIcon
 * - User synchronization → UserRound
 * - Unleash → UnleashIcon
 * - OpenSearch / Valkey → product icons
 * - Deployments → RocketIcon
 * - Cluster audit → TerminalIcon
 */
export const icons: { [typename: string]: Component } = {
	/* Applications (various operations) */
	ApplicationCreatedActivityLogEntry: PackageIcon,
	ApplicationDeletedActivityLogEntry: PackageIcon,
	ApplicationRestartedActivityLogEntry: PackageIcon,
	ApplicationScaledActivityLogEntry: PackageIcon,
	ApplicationUpdatedActivityLogEntry: PackageIcon,

	/* Deployments & jobs */
	DeploymentActivityLogEntry: RocketIcon,
	ServiceMaintenanceActivityLogEntry: CogIcon,
	JobCreatedActivityLogEntry: BriefcaseClockIcon,
	JobTriggeredActivityLogEntry: BriefcaseClockIcon,
	JobDeletedActivityLogEntry: BriefcaseClockIcon,
	JobRunDeletedActivityLogEntry: BriefcaseClockIcon,
	JobUpdatedActivityLogEntry: BriefcaseClockIcon,

	/* Credentials */
	KafkaCredentialsCreatedActivityLogEntry: KafkaIcon,
	OpenSearchCredentialsCreatedActivityLogEntry: OpenSearchIcon,
	ValkeyCredentialsCreatedActivityLogEntry: ValkeyIcon,

	/* Secrets */
	SecretCreatedActivityLogEntry: PadlockLockedIcon,
	SecretDeletedActivityLogEntry: PadlockLockedIcon,
	SecretValueAddedActivityLogEntry: PadlockLockedIcon,
	SecretValueRemovedActivityLogEntry: PadlockLockedIcon,
	SecretValueUpdatedActivityLogEntry: PadlockLockedIcon,
	SecretValuesViewedActivityLogEntry: PadlockLockedIcon,
	SecretUpdatedActivityLogEntry: PadlockLockedIcon,

	/* Configs */
	ConfigCreatedActivityLogEntry: FileTextIcon,
	ConfigDeletedActivityLogEntry: FileTextIcon,
	ConfigUpdatedActivityLogEntry: FileTextIcon,
	GenericKubernetesResourceActivityLogEntry: TerminalIcon,

	/* Repositories */
	RepositoryAddedActivityLogEntry: BranchingIcon,
	RepositoryRemovedActivityLogEntry: BranchingIcon,

	/* Team & members */
	TeamMemberAddedActivityLogEntry: PersonGroupIcon,
	TeamMemberRemovedActivityLogEntry: PersonGroupIcon,
	TeamMemberSetRoleActivityLogEntry: PersonGroupIcon,
	TeamCreatedActivityLogEntry: PersonGroupIcon,
	TeamUpdatedActivityLogEntry: PersonGroupIcon,
	TeamEnvironmentUpdatedActivityLogEntry: PersonGroupIcon,
	TeamCreateDeleteKeyActivityLogEntry: CogIcon,
	TeamConfirmDeleteKeyActivityLogEntry: CogIcon,

	/* User synchronization */
	UserSyncAdminGrantedActivityLogEntry: UserRound,
	UserSyncAdminRevokedActivityLogEntry: UserRound,
	UserSyncRoleAssignedActivityLogEntry: UserRound,
	UserSyncRoleRevokedActivityLogEntry: UserRound,
	UserSyncUserCreatedActivityLogEntry: UserRound,
	UserSyncUserDeletedActivityLogEntry: UserRound,
	UserSyncUserUpdatedActivityLogEntry: UserRound,

	/* Unleash */
	UnleashInstanceCreatedActivityLogEntry: UnleashIcon,
	UnleashInstanceDeletedActivityLogEntry: UnleashIcon,
	UnleashInstanceUpdatedActivityLogEntry: UnleashIcon,

	/* Stores */
	OpenSearchCreatedActivityLogEntry: OpenSearchIcon,
	OpenSearchDeletedActivityLogEntry: OpenSearchIcon,
	OpenSearchUpdatedActivityLogEntry: OpenSearchIcon,

	ValkeyCreatedActivityLogEntry: ValkeyIcon,
	ValkeyDeletedActivityLogEntry: ValkeyIcon,
	ValkeyUpdatedActivityLogEntry: ValkeyIcon,
	ValkeyMaintenanceStartedActivityLogEntry: ValkeyIcon,

	KafkaTopicUpdatedActivityLogEntry: KafkaIcon,

	/* Security / Audit */
	VulnerabilityUpdatedActivityLogEntry: VirusIcon,
	VulnerabilitySuppressionActivityLogEntry: VirusIcon,
	ClusterAuditActivityLogEntry: TerminalIcon,
	PostgresCreatedActivityLogEntry: PostgreSQLIcon,
	PostgresUpdatedActivityLogEntry: PostgreSQLIcon,
	PostgresDeletedActivityLogEntry: PostgreSQLIcon,
	PostgresBackupActivityLogEntry: PostgreSQLIcon,
	PostgresGrantAccessActivityLogEntry: PadlockLockedIcon,
	PostgresPersonalAccessCreatedActivityLogEntry: PadlockLockedIcon,
	PostgresPersonalAccessConnectionActivityLogEntry: PostgreSQLIcon,

	/* Fallback / infra ops */
	TeamDeployKeyUpdatedActivityLogEntry: CogIcon,
	FeatureSettingsUpdatedActivityLogEntry: CogIcon,
	ReconcilerConfiguredActivityLogEntry: CogIcon,
	ReconcilerEnabledActivityLogEntry: CogIcon,
	ReconcilerDisabledActivityLogEntry: CogIcon,

	/* Service accounts */
	ServiceAccountCreatedActivityLogEntry: RobotIcon,
	ServiceAccountDeletedActivityLogEntry: RobotIcon,
	ServiceAccountUpdatedActivityLogEntry: RobotIcon,
	ServiceAccountTokenCreatedActivityLogEntry: RobotIcon,
	ServiceAccountTokenDeletedActivityLogEntry: RobotIcon,
	ServiceAccountTokenUpdatedActivityLogEntry: RobotIcon,
	ServiceAccountWorkloadBindingAddedActivityLogEntry: RobotIcon,
	ServiceAccountWorkloadBindingRemovedActivityLogEntry: RobotIcon,
	RoleAssignedToServiceAccountActivityLogEntry: RobotIcon,
	RoleRevokedFromServiceAccountActivityLogEntry: RobotIcon,
	WebhookCreatedActivityLogEntry: Webhook,
	WebhookDeletedActivityLogEntry: Webhook,
	WebhookUpdatedActivityLogEntry: Webhook
};
