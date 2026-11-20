export interface AdventTip {
	title: string;
	text: string;
	link: string;
}

export const adventTips: readonly AdventTip[] = [
	{
		title: 'Give your workloads a name tag',
		text: 'Labels make related resources easier to find. Put your own labels under metadata.labels in the manifest; Nais propagates them to the Kubernetes resources your workload owns.',
		link: '/operate/how-to/labels/'
	},
	{
		title: 'Follow the cost of Christmas',
		text: 'Your team’s Cost tab in Console breaks down spending by service. Start there to find the biggest opportunities, rather than guessing which application is expensive.',
		link: '/workloads/how-to/cost-optimization/'
	},
	{
		title: 'Make room in the resource budget',
		text: 'Compare requested CPU and memory with actual usage in Console’s Utilization tab. Right-size requests using observed usage and enough headroom; check the effect before changing another workload.',
		link: '/workloads/how-to/cost-optimization/'
	},
	{
		title: 'Wrap secrets separately',
		text: 'Keep credentials out of source control and workload manifests. Manage user-defined secrets separately in Console; platform-provided secrets, such as service credentials, are managed by Nais.',
		link: '/services/secrets/'
	},
	{
		title: 'Deliver secrets to the right place',
		text: 'A workload can read a secret as environment variables with spec.envFrom, or as files with spec.filesFrom and a mountPath. Choose the form your application needs instead of copying secret values into its configuration.',
		link: '/services/secrets/how-to/workload/'
	},
	{
		title: 'Leave less room for vulnerabilities',
		text: 'Include an SBOM and attestations in your image build, then use Console to inspect the running workload’s vulnerabilities. Updating a dependency only helps production once the new image is built and deployed.',
		link: '/services/vulnerabilities/'
	},
	{
		title: 'Give urgent findings a doorbell',
		text: 'Nais exposes vulnerability metrics for alerting. Priority-based alerts can highlight known exploitation and high-priority findings, so the team can respond without relying on someone remembering to check a dashboard.',
		link: '/services/vulnerabilities/how-to/alert-on-vulnerabilities/'
	},
	{
		title: 'One image, different environments',
		text: 'Read environment-specific configuration from environment variables instead of baking it into the application image. The same build can then move between environments without being rebuilt for each one.',
		link: '/workloads/explanations/good-practices/'
	},
	{
		title: 'Ready is not the same as alive',
		text: 'A readiness probe decides whether a pod should receive traffic. A liveness probe decides whether it needs restarting. Give them separate endpoints and avoid restarting an otherwise healthy application just because a dependency is temporarily unavailable.',
		link: '/workloads/explanations/good-practices/'
	},
	{
		title: 'Let the sleigh land gently',
		text: 'Handle shutdown signals so your application can finish ongoing work and close connections cleanly. Graceful shutdown matters during ordinary deployments too, not just when something goes wrong.',
		link: '/workloads/explanations/good-practices/'
	},
	{
		title: 'Send invitations, not open doors',
		text: 'Declare the inbound and outbound access policies your workload actually needs. For another team, use its team name as namespace in the rule; omitting namespace means your own team.',
		link: '/workloads/how-to/access-policies/'
	},
	{
		title: 'Network access is only the first gate',
		text: 'An access policy permits network traffic; it does not replace authentication or application authorization. Choose the appropriate identity provider and validate that the caller is allowed to perform the requested action.',
		link: '/auth/'
	},
	{
		title: 'Trade long-lived keys for identity',
		text: 'Workload identity federation lets compatible external services trust your workload without a permanent API key. Nais injects a short-lived identity token; always re-read its file before use because it rotates.',
		link: '/auth/workload-identity/'
	},
	{
		title: 'Pick the right identity provider',
		text: 'Entra ID serves employees and internal services, ID-porten serves citizens, TokenX carries citizen identity between internal applications, and Maskinporten handles machine-to-machine access between organizations.',
		link: '/auth/'
	},
	{
		title: 'Let the platform help with tokens',
		text: 'For a Maskinporten integration, the injected NAIS_TOKEN_ENDPOINT provides an HTTP interface for acquiring tokens. Follow the provider-specific guide instead of putting long-lived credentials and custom token handling in application code.',
		link: '/auth/maskinporten/how-to/consume/'
	},
	{
		title: 'A decoded token is not a validated token',
		text: 'The TokenX introspection endpoint returns an active flag. Check that flag, not just the HTTP status: an invalid token can still produce HTTP 200. Your application must also enforce its own authorization requirements.',
		link: '/auth/tokenx/how-to/secure/'
	},
	{
		title: 'Leave a useful trail',
		text: 'Application logs written to stdout and stderr are collected by the platform. Keep them useful for diagnosis without logging secrets or sensitive user data; use the documented private-log setup when needed.',
		link: '/observability/tutorials/getting-started/'
	},
	{
		title: 'Measure the important things',
		text: 'Logs explain individual events; metrics help show how the service behaves over time. Use request rate, errors and duration as a starting point, and add metrics that describe the work your application does.',
		link: '/observability/'
	},
	{
		title: 'Follow a request through the snow',
		text: 'Nais supports OpenTelemetry auto-instrumentation for supported runtimes. Enable it for your workload, send some traffic, and use Nais APM to explore slow operations, errors and downstream dependencies.',
		link: '/observability/tutorials/getting-started/'
	},
	{
		title: 'Make deployments repeatable',
		text: 'Authorize your repository for deployment in Console. The current GitHub Actions guide uses nais/setup and nais apply to deploy a manifest; pin actions to commit SHAs and grant only the permissions the workflow needs.',
		link: '/build/how-to/build-and-deploy/'
	},
	{
		title: 'Give configuration its own delivery route',
		text: 'Environment mixins keep shared manifest settings together with environment-specific overrides. A manifest-only deployment can reuse the running image, so a configuration change does not have to wait for a fresh image build.',
		link: '/build/how-to/deploy-pipeline/'
	},
	{
		title: 'Let a job finish the wrapping',
		text: 'Use a Nais job for work that should complete and exit. Add a schedule for recurring tasks, or omit it for a one-off run, rather than keeping an application running just to wait for the next task.',
		link: '/workloads/job/'
	},
	{
		title: 'Scale with a plan',
		text: 'Review minimum and maximum replica counts before a quiet period. Nais supports CPU-based scaling and Kafka consumer lag; Kafka partition count also limits useful consumer parallelism. Keep enough capacity for the service’s availability needs.',
		link: '/workloads/application/reference/automatic-scaling/'
	},
	{
		title: 'Give your future self a recovery plan',
		text: 'Know how to restore before you need to. For Nais Postgres, a point-in-time restore creates a new branch without moving workloads automatically. Inspect the restored data and follow the activation procedure deliberately; Cloud SQL has a separate restore guide.',
		link: '/persistence/postgres/how-to/restore-point-in-time/'
	}
];

export function parseAdventDay(value: string | null): number | null {
	return value && /^(?:[1-9]|1\d|2[0-4])$/.test(value) ? Number(value) : null;
}

export function getAdventCalendar(date: string | undefined, override: string | null = null) {
	const [year, month, day] = (date ?? '1970-01-01').split('-').map(Number);
	const previewDay = parseAdventDay(override);
	return {
		year,
		previewDay,
		today: previewDay ?? (month === 12 && day <= 24 ? day : null),
		unlockedDays: previewDay ?? (month === 12 ? Math.min(day, 24) : 0),
		href: previewDay ? `/advent?day=${previewDay}` : '/advent'
	};
}
