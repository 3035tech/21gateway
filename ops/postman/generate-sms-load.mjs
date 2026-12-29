#!/usr/bin/env node

import { randomInt, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const DEFAULT_RECORDS = 10_000;
const MAX_BATCH_SIZE = 200;
const DIALING_CODES = [11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35, 37, 38, 41, 42, 43, 44, 45, 46, 47, 48, 49, 51, 53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69, 71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87, 88, 89, 91, 93, 94, 95, 96, 97, 98, 99];

function readOptions(argv) {
  const values = new Map();
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (!argument.startsWith('--') || index + 1 >= argv.length) throw new Error(`Unexpected argument: ${argument}`);
    values.set(argument.slice(2), argv[++index]);
  }
  const mode = values.get('mode') ?? 'batch';
  if (!['batch', 'single', 'scheduled'].includes(mode)) throw new Error('--mode must be batch, single, or scheduled');
  const defaultRecords = mode === 'scheduled' ? 5_000 : DEFAULT_RECORDS;
  const records = Number(values.get('records') ?? defaultRecords);
  const batchSize = mode === 'single' ? 1 : Number(values.get('batch-size') ?? MAX_BATCH_SIZE);
  if (!Number.isSafeInteger(records) || records < 1 || records % batchSize !== 0) throw new Error('--records must be a positive integer divisible by --batch-size');
  if (!Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > MAX_BATCH_SIZE || (mode === 'single' && batchSize !== 1)) {
    throw new Error(`--batch-size must be between 1 and ${MAX_BATCH_SIZE}; single mode requires 1`);
  }
  const suffix = mode === 'scheduled' ? '5k' : '10k';
  const defaultOut = `sms-load-${mode}-${suffix}.postman-data.json`;
  return { mode, records, batchSize, output: values.get('out') ?? defaultOut };
}

function makeDestination(used) {
  while (true) {
    const ddd = DIALING_CODES[randomInt(DIALING_CODES.length)];
    const subscriber = `9${String(randomInt(100_000_000)).padStart(8, '0')}`;
    const destination = `${ddd}${subscriber}`;
    if (!used.has(destination)) { used.add(destination); return destination; }
  }
}

function makeRows(records, batchSize) {
  const used = new Set();
  const runId = randomUUID().replaceAll('-', '').slice(0, 10);
  const rows = [];
  for (let first = 1; first <= records; first += batchSize) {
    const sms = [];
    for (let sequence = first; sequence < first + batchSize; sequence += 1) {
      const padded = String(sequence).padStart(String(records).length, '0');
      sms.push({
        messageText: `Carga Postman sandbox ${padded}/${records}`,
        destination: makeDestination(used),
        correlationId: `load-${runId}-${padded}`,
      });
    }
    rows.push({ batchNumber: rows.length + 1, payload: JSON.stringify({ sms }) });
  }
  return rows;
}

const { mode, records, batchSize, output } = readOptions(process.argv.slice(2));
const rows = makeRows(records, batchSize);
const destination = resolve(import.meta.dirname, output);
await writeFile(destination, `${JSON.stringify(rows)}\n`, { mode: 0o600 });
process.stdout.write(`Generated ${records} SMS records as ${rows.length} Postman iterations (${mode}): ${destination}\n`);
