/** Entry point: HTTP (health and the built game) plus the game WebSocket at /ws. See docs/DEPLOYMENT.md. */
import { startServer } from './app';
const s = await startServer({ port: Number(process.env.PORT ?? 8787), host: process.env.HOST ?? '0.0.0.0' });
console.log(`Skybreak server on port ${s.port}, accounts in ${s.storage}`);
const stop = (): void => { void s.close().then(() => process.exit(0)); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
