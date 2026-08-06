'use strict';

/**
 * Guards the rule data itself rather than the pipeline. These catch the two
 * mistakes that are easy to make when adding a rule: writing one that never
 * fires, and placing a short phrase before a longer phrase that contains it
 * (which strands a fragment, e.g. "please" before "could you please" leaves
 * "could you").
 */

const assert = require('node:assert');
const test = require('node:test');
const RULES = require('../lib/rules.js');
const { compress } = require('../lib/compressor.js');

const PHRASE_GROUPS = {
  POLITENESS_PHRASES: RULES.POLITENESS_PHRASES,
  GREETING_OPENERS: RULES.GREETING_OPENERS,
  FILLER_WORDS: RULES.FILLER_WORDS,
  WORDY_PHRASES: RULES.WORDY_PHRASES.map((pair) => pair[0])
};

test('every phrase compiles and actually fires', () => {
  const dead = [];
  for (const phrase of [...RULES.POLITENESS_PHRASES, ...RULES.FILLER_WORDS, ...RULES.WORDY_PHRASES.map((p) => p[0])]) {
    const probe = `Some leading text ${phrase} and some trailing text here.`;
    const result = compress(probe, { aggressiveness: 'aggressive' });
    if (result.text === probe) dead.push(phrase);
  }
  assert.deepStrictEqual(dead, [], 'these phrases never match their own text');
});

test('every greeting opener fires at the start of a message', () => {
  const dead = [];
  for (const greeting of RULES.GREETING_OPENERS) {
    const probe = `${greeting}, summarize the attached document for me.`;
    const result = compress(probe, { aggressiveness: 'balanced' });
    if (result.text.toLowerCase().startsWith(greeting.toLowerCase())) dead.push(greeting);
  }
  assert.deepStrictEqual(dead, [], 'these greetings never match');
});

test('no phrase precedes a longer phrase that contains it', () => {
  const violations = [];
  for (const [group, list] of Object.entries(PHRASE_GROUPS)) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        if (list[j] !== list[i] && list[j].includes(list[i])) {
          violations.push(`${group}: "${list[i]}" (#${i}) must come after "${list[j]}" (#${j})`);
        }
      }
    }
  }
  assert.deepStrictEqual(violations, []);
});

test('no duplicate phrases within a group', () => {
  for (const [group, list] of Object.entries(PHRASE_GROUPS)) {
    const dupes = [...new Set(list.filter((v, i) => list.indexOf(v) !== i))];
    assert.deepStrictEqual(dupes, [], `${group} contains duplicates`);
  }
});

test('wordy phrase replacements are shorter than what they replace', () => {
  const longer = RULES.WORDY_PHRASES.filter(([from, to]) => to.length >= from.length);
  assert.deepStrictEqual(longer, [], 'these replacements would not save anything');
});
