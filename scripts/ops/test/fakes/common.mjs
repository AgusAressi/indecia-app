// Utilidades de los ejecutables falsos: leen el escenario de FAKE_SCENARIO y anotan cada llamada en `recordFile`.
import fs from 'node:fs';

export const scenario = JSON.parse(fs.readFileSync(process.env.FAKE_SCENARIO, 'utf8'));
export const record = entry => fs.appendFileSync(scenario.recordFile, `${JSON.stringify(entry)}\n`);
export const records = () => (fs.existsSync(scenario.recordFile)
  ? fs.readFileSync(scenario.recordFile, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line))
  : []);
export const readStdin = async () => { const chunks = []; for await (const chunk of process.stdin) chunks.push(chunk); return Buffer.concat(chunks); };
export const write = chunk => new Promise(resolve => { if (process.stdout.write(chunk)) resolve(); else process.stdout.once('drain', resolve); });
export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
export { FAKE_AGE_HEADER, xor } from './codec.mjs';
