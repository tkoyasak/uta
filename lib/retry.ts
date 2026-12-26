/** How long to wait after `failures` failed requests in a row. */
export const retryDelay = (failures: number) => Math.min(1000 * 2 ** (failures - 1), 8000);
