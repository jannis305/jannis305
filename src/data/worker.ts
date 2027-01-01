export const makeWorker = () => new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });
