export const pageSizeParam = 'pageSize';
export const pageSizes = [25, 50] as const;
export type PageSize = (typeof pageSizes)[number];

export function parsePageSize(value: string | null): PageSize {
	return value === String(pageSizes[1]) ? pageSizes[1] : pageSizes[0];
}
