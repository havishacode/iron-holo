import test from 'node:test';
import assert from 'node:assert/strict';
import { matchCustom, fillReply, parseTeach, sanitizeCustom } from '../src/custom.js';
import { DEFAULT_COMMANDS } from '../src/custom-commands.js';

test('exact and contained matches, longest wins, wake word ignored', () => {
  assert.equal(matchCustom('Jarvis, what time is it?', DEFAULT_COMMANDS).reply, 'It is {time}, sir.');
  assert.equal(matchCustom("what's the time", DEFAULT_COMMANDS).triggers[0], 'what time is it');
  assert.equal(matchCustom('hey could you tell me a joke please', DEFAULT_COMMANDS).triggers[0], 'tell me a joke');
  assert.equal(matchCustom('explode', DEFAULT_COMMANDS), null);
  const cmds = [{ triggers: ['movie time'], reply: 'a' }, { triggers: ['movie time now please'], reply: 'b' }];
  assert.equal(matchCustom('movie time', cmds).reply, 'a');
});

test('single words only match exactly', () => {
  const cmds = [{ triggers: ['showtime'], reply: 'x' }];
  assert.ok(matchCustom('showtime', cmds));
  assert.equal(matchCustom('it is showtime again', cmds), null);
});

test('reply templates', () => {
  assert.equal(fillReply('It is {time}, sir.', { time: '9:05 PM' }), 'It is 9:05 PM, sir.');
  assert.equal(fillReply(['a', 'b', 'c'], {}, () => 0.99), 'c');
  assert.equal(fillReply('Look at the {part}.', {}), 'Look at the selected part.');
  assert.equal(fillReply('{unknown}', {}), '{unknown}');
});

test('teaching by voice', () => {
  assert.deepEqual(parseTeach('Jarvis, when I say movie time, say enjoy the show'), { kind: 'teach', trigger: 'movie time', reply: 'enjoy the show', run: [] });
  assert.deepEqual(parseTeach('when I say hello there say hi sir'), { kind: 'teach', trigger: 'hello there', reply: 'hi sir', run: [] });
  assert.deepEqual(parseTeach('when I say party do explode and rotate left then zoom in'), { kind: 'teach', trigger: 'party', reply: '', run: ['explode', 'rotate left', 'zoom in'] });
  assert.deepEqual(parseTeach('forget movie time'), { kind: 'forget', trigger: 'movie time' });
  assert.equal(parseTeach('forget it'), null);
  assert.deepEqual(parseTeach('what have I taught you'), { kind: 'list' });
  assert.equal(parseTeach('explode the suit'), null);
});

test('stored data is sanitised', () => {
  const out = sanitizeCustom([
    { triggers: ['ok', 'hello there'], reply: 'x'.repeat(999), run: ['explode', 7] },
    { triggers: [], reply: 'no trigger' },
    { triggers: ['nothing to do'] },
    'junk',
  ]);
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].triggers, ['hello there']);
  assert.equal(out[0].reply.length, 200);
  assert.deepEqual(out[0].run, ['explode', '7']);
  assert.deepEqual(sanitizeCustom('nope'), []);
});

import { parseCommand } from '../src/commands.js';
test('every action in the built-in phrases is a real command', () => {
  for (const c of DEFAULT_COMMANDS) {
    for (const step of c.run || []) {
      if (/^wait \d+$/i.test(step)) continue;
      const type = parseCommand(step, { parts: [], models: [] }).type;
      assert.ok(!['unknown', 'none', 'ask'].includes(type), `"${step}" parsed as ${type}`);
    }
  }
});
