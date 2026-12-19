import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reportsFinishedWork } from '../src/roster/items.ts';

const WAKES = [
  'Done and installed: the loading-screen error flood fix',
  'Done and installed (game was closed; backup at C:\\x)',
  'Done. Fix will be installed on restart',
  'Done, starting the next task',
  'Eurofighter milestone 4 (for WhatsApp): SPEAR fixed, installed in the game',
  'Results: 12 of 14 missions passed',
  'Task 038 merged',
  'Ready for you to test: the new menu',
  'Eurofighter milestone 3 (for WhatsApp): version 3 is saved.',
  'Eurofighter milestone 5: final SPEAR fix packaged.',
  'Error-flood fix confirmed on the launch just now',
];
const QUIET = [
  'SPEAR 3: cause found, fix under way (for WhatsApp).',
  'Starting the build now',
  'Not confirmed yet: waiting for the next launch',
  'Build not saved yet',
  'Fix not done yet: waiting on the game to close',
  'Not finished: still building',
  'Results pending',
  'Not deployed yet',
  'Not ready for you',
  'Plan for goal #157',
  '',
  'Working on the menu\nstill going\ndone',
];

test('reportsFinishedWork: headlines that report finished work or results', () => {
  for (const body of WAKES) assert.equal(reportsFinishedWork(body), true, body);
});

test('reportsFinishedWork: progress notes, not-finished headlines and empty text stay quiet', () => {
  for (const body of QUIET) assert.equal(reportsFinishedWork(body), false, JSON.stringify(body));
});

test('reportsFinishedWork looks only at the first 160 characters of the first line, case-insensitively', () => {
  assert.equal(reportsFinishedWork('DONE: shipped\r\nmore'), true);
  assert.equal(reportsFinishedWork(`${'x'.repeat(170)} done`), false);
  assert.equal(reportsFinishedWork('abandoned the plan'), false);
});
