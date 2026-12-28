export const retryDelay = (failures: number) => Math.min(1000 * 2 ** (failures - 1), 8000);
