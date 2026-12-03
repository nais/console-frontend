<script lang="ts">
	import { Tooltip } from '#lib/shadcn/ui/index.js';
	import { differenceInDays, format, formatDistanceStrict, isSameYear } from 'date-fns';
	import { enGB } from 'date-fns/locale';
	import type { Snippet } from 'svelte';

	const DISTANCE_THRESHOLD_DAYS = 7;

	const {
		time,
		dateFormat = 'PPPP',
		distance = false,
		trigger,
		nativeTooltip = false
	}: {
		time: Date | string;
		dateFormat?: string;
		distance?: boolean;
		trigger?: Snippet<[Snippet]>;
		nativeTooltip?: boolean;
	} = $props();

	let tick = $state(0);

	const normalizedTime = $derived(time instanceof Date ? time : new Date(time));
	const isValidDate = $derived(!Number.isNaN(normalizedTime.getTime()));

	let fullTimestamp = $derived(
		isValidDate ? format(normalizedTime, 'dd. MMMM yyyy HH:mm:ss', { locale: enGB }) : ''
	);

	function isRecent(): boolean {
		if (!isValidDate) return false;
		return Math.abs(differenceInDays(new Date(), normalizedTime)) < DISTANCE_THRESHOLD_DAYS;
	}

	function distanceText(): string {
		if (isRecent()) {
			return formatDistanceStrict(normalizedTime, Date.now(), { addSuffix: true });
		}
		if (isSameYear(normalizedTime, new Date())) {
			return format(normalizedTime, 'd MMM, HH:mm', { locale: enGB });
		}
		return format(normalizedTime, 'd MMM yyyy, HH:mm', { locale: enGB });
	}

	let text = $derived.by(() => {
		void tick;
		if (!isValidDate) return '';
		if (distance) {
			return distanceText();
		}
		return format(normalizedTime, dateFormat, { locale: enGB });
	});

	let tooltipContent = $derived.by(() => {
		void tick;
		if (!isValidDate) return '';
		if (distance && !isRecent()) {
			const relative = formatDistanceStrict(normalizedTime, Date.now(), { addSuffix: true });
			return `${fullTimestamp} (${relative})`;
		}
		return fullTimestamp;
	});

	$effect(() => {
		if (!distance || !isValidDate) return;

		let timeout: ReturnType<typeof setTimeout>;
		const schedule = () => {
			const delay = isRecent() ? 1000 : 60_000;
			timeout = setTimeout(() => {
				tick++;
				schedule();
			}, delay);
		};
		schedule();

		return () => clearTimeout(timeout);
	});

	const datetime = $derived(isValidDate ? normalizedTime.toISOString() : undefined);
</script>

{#snippet timestamp()}
	<time {datetime} title={nativeTooltip ? tooltipContent || undefined : undefined}>{text}</time>
{/snippet}

{#snippet content()}
	{#if trigger}
		{@render trigger(timestamp)}
	{:else}
		{@render timestamp()}
	{/if}
{/snippet}

{#if tooltipContent && !nativeTooltip}
	<Tooltip content={tooltipContent}>
		{@render content()}
	</Tooltip>
{:else}
	{@render content()}
{/if}
