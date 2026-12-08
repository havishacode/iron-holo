import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand, matchPart, parseAmount, normalize } from '../src/commands.js';

const parts = ['Helmet', 'Faceplate', 'Arc reactor', 'Chest plate', 'Waist & pelvis', 'Pauldrons', 'Repulsors', 'Joint actuators', 'LP compressor', 'HP compressor'];
const models = [
  { id: 'suit', aliases: ['iron man', 'suit', 'armor'] },
  { id: 'jet', aliases: ['jet engine', 'jet', 'turbofan'] },
  { id: 'car', aliases: ['sports car', 'car'] },
  { id: 'brain', aliases: ['brain'] },
];
const ctx = (o = {}) => ({ assembling: false, parts, models, selected: -1, ...o });
const type = (s, o) => parseCommand(s, ctx(o)).type;

test('wake word and filler are stripped', () => {
  assert.equal(normalize('Hey Jarvis, could you please explode it?'), 'explode it');
});

test('explode and collapse', () => {
  assert.deepEqual(parseCommand('Jarvis, explode', ctx()), { type: 'explode', amount: 1 });
  assert.equal(parseCommand('explode to 40 percent', ctx()).amount, 0.4);
  assert.equal(parseCommand('open it up halfway', ctx()).amount, 0.5);
  assert.equal(parseCommand('show me the exploded view', ctx()).type, 'explode');
  assert.equal(type('put it back together'), 'collapse');
  assert.equal(type('assemble'), 'collapse');
});

test('assembly guide', () => {
  assert.equal(type('start assembly'), 'assembly_start');
  assert.equal(type('walk me through it'), 'assembly_start');
  assert.equal(type('next', { assembling: true }), 'assembly_next');
  assert.equal(type('go back', { assembling: true }), 'assembly_prev');
  assert.equal(type('repeat that', { assembling: true }), 'assembly_repeat');
  assert.equal(type('play', { assembling: true }), 'assembly_play');
  assert.equal(type('exit assembly', { assembling: true }), 'assembly_exit');
  assert.deepEqual(parseCommand('go to step three', ctx()), { type: 'assembly_goto', step: 2 });
});

test('next outside assembly switches model', () => {
  assert.equal(type('next model'), 'model_next');
  assert.equal(type('next'), 'model_next');
  assert.equal(type('previous model'), 'model_prev');
});

test('models by name', () => {
  assert.deepEqual(parseCommand('load the jet engine', ctx()), { type: 'model_set', id: 'jet' });
  assert.deepEqual(parseCommand('show me the brain', ctx()), { type: 'model_set', id: 'brain' });
  assert.deepEqual(parseCommand('switch to iron man', ctx()), { type: 'model_set', id: 'suit' });
});

test('part matching', () => {
  assert.equal(matchPart('show the helmet', parts), 0);
  assert.equal(matchPart('the hp compressor', parts), 9);
  assert.equal(matchPart('pauldron', parts), 5);
  assert.equal(matchPart('nothing relevant', parts), -1);
  assert.deepEqual(parseCommand('highlight the arc reactor', ctx()), { type: 'inspect', part: 2 });
  assert.deepEqual(parseCommand('what does the arc reactor do', ctx()), { type: 'describe', part: 2 });
  assert.deepEqual(parseCommand('what is this', ctx({ selected: 6 })), { type: 'describe', part: 6 });
});

test('deep questions go to Claude with the part attached', () => {
  const c = parseCommand('why is the faceplate gold', ctx());
  assert.equal(c.type, 'ask');
  assert.equal(c.part, 1);
  assert.equal(parseCommand('how does it work', ctx({ selected: 3 })).part, 3);
  assert.equal(type('who built this?'), 'ask');
});

test('camera and toggles', () => {
  assert.equal(type('zoom in'), 'zoom');
  assert.equal(parseCommand('zoom out', ctx()).dir, 1);
  assert.equal(parseCommand('rotate left', ctx()).dir, 'left');
  assert.equal(parseCommand('show me the back', ctx()).dir, 'around');
  assert.deepEqual(parseCommand('stop spinning', ctx()), { type: 'spin', on: false });
  assert.deepEqual(parseCommand('hide the labels', ctx()), { type: 'toggle', what: 'labels', on: false });
  assert.deepEqual(parseCommand('activate the HUD', ctx()), { type: 'toggle', what: 'hud', on: true });
  assert.deepEqual(parseCommand('hud off', ctx()), { type: 'toggle', what: 'hud', on: false });
  assert.deepEqual(parseCommand('mute', ctx()), { type: 'toggle', what: 'voice', on: false });
  assert.equal(type('reset the view'), 'reset');
});

test('scan, share, notes, status, help', () => {
  assert.equal(type('scan this'), 'scan');
  assert.equal(type('what am I holding'), 'scan');
  assert.equal(type('copy the share link'), 'share');
  assert.deepEqual(parseCommand('add note: Check the seal on this', ctx()), { type: 'note', text: 'Check the seal on this' });
  assert.equal(type('clear the note'), 'note_clear');
  assert.equal(type('status report'), 'status');
  assert.equal(type('help'), 'help');
  assert.equal(type('suit up'), 'powerup');
  assert.equal(type('go to sleep'), 'sleep');
});

test('edge cases', () => {
  assert.equal(type(''), 'none');
  assert.equal(type('hm'), 'unknown');
  assert.equal(parseAmount('nothing here'), null);
  assert.equal(parseCommand('tell me a joke about robots', ctx()).type, 'ask');
});
