'use strict';

const assert = require('node:assert');
const test = require('node:test');
const { compress } = require('../lib/compressor.js');
const { estimateTokens } = require('../lib/tokenizer.js');

test('strips politeness phrases and greeting without changing the ask', () => {
  const input = "Hi there, could you please write me a short poem about the ocean? Thanks so much!";
  const result = compress(input, { aggressiveness: 'light' });
  assert.match(result.text, /poem about the ocean/i);
  assert.doesNotMatch(result.text, /could you please/i);
  assert.doesNotMatch(result.text, /thanks so much/i);
  assert.ok(result.compressedTokens < result.originalTokens);
});

test('balanced tier replaces wordy phrases with concise equivalents', () => {
  const input = "In order to finish this, due to the fact that we are low on time, please take into consideration the deadline.";
  const result = compress(input, { aggressiveness: 'balanced' });
  assert.match(result.text, /\bto finish this\b/i);
  assert.match(result.text, /\bbecause\b/i);
  assert.match(result.text, /\bconsider\b/i);
  assert.doesNotMatch(result.text, /in order to/i);
  assert.doesNotMatch(result.text, /due to the fact that/i);
});

test('balanced tier removes duplicate sentences', () => {
  const input = "Please write unit tests for the login function. Write unit tests for the login function. Also add integration tests.";
  const result = compress(input, { aggressiveness: 'balanced' });
  const occurrences = (result.text.match(/unit tests for the login function/gi) || []).length;
  assert.strictEqual(occurrences, 1);
  assert.match(result.text, /integration tests/i);
});

test('aggressive tier strips hedge words that balanced tier keeps', () => {
  const input = "This is actually a really simple bug, just fix it quickly.";
  const balanced = compress(input, { aggressiveness: 'balanced' });
  const aggressive = compress(input, { aggressiveness: 'aggressive' });
  assert.match(balanced.text, /actually/i);
  assert.doesNotMatch(aggressive.text, /\bactually\b/i);
  assert.doesNotMatch(aggressive.text, /\breally\b/i);
});

test('never mutates fenced code blocks', () => {
  const input = "Please clean this up:\n\n```js\nfunction add( a,  b ) {\n  return a+b; // please keep this comment\n}\n```\n\nThanks!";
  const result = compress(input, { aggressiveness: 'aggressive' });
  assert.match(result.text, /function add\( a,  b \) \{\n  return a\+b; \/\/ please keep this comment\n\}/);
});

test('never mutates URLs', () => {
  const input = "Please summarize https://example.com/some-path?x=1&y=please-keep-me exactly.";
  const result = compress(input, { aggressiveness: 'aggressive' });
  assert.match(result.text, /https:\/\/example\.com\/some-path\?x=1&y=please-keep-me/);
});

test('capitalizes the sentence after a leading phrase is removed', () => {
  const input = "Could you please explain how promises work in JavaScript?";
  const result = compress(input, { aggressiveness: 'light' });
  assert.match(result.text, /^Explain how promises work in JavaScript\?$/);
});

test('handles empty input without throwing', () => {
  const result = compress('', { aggressiveness: 'balanced' });
  assert.strictEqual(result.text, '');
  assert.strictEqual(result.originalTokens, 0);
  assert.strictEqual(result.compressedTokens, 0);
});

test('falls back to trimmed original if compression would empty the text', () => {
  const input = "Please.";
  const result = compress(input, { aggressiveness: 'aggressive' });
  assert.ok(result.text.length > 0);
});

test('does not leave a doubled period where a phrase was removed', () => {
  const input = "I was hoping you could explain it in simple terms, if possible. I really appreciate your help.";
  const result = compress(input, { aggressiveness: 'balanced' });
  assert.doesNotMatch(result.text, /\.\s*\./);
  assert.strictEqual(result.text, 'Explain it in simple terms.');
});

test('does not leave orphan punctuation at the start', () => {
  const input = "Hope you are doing well! Summarize this.";
  const result = compress(input, { aggressiveness: 'balanced' });
  assert.strictEqual(result.text, 'Summarize this.');
});

test('preserves a deliberate ellipsis', () => {
  const result = compress('Wait... could you please rethink that?', { aggressiveness: 'balanced' });
  assert.match(result.text, /Wait\.\.\./);
});

test('preserves deliberate repeated terminators', () => {
  assert.match(compress('What?! Please explain.', { aggressiveness: 'balanced' }).text, /What\?!/);
  assert.match(compress('Is this right?? Please confirm.', { aggressiveness: 'balanced' }).text, /right\?\?/);
});

test('capitalizes the first word of a paragraph after a code block', () => {
  const input = "Review this:\n\n```js\nlet a=1;\n```\n\nplease find bugs. Thanks!";
  const result = compress(input, { aggressiveness: 'balanced' });
  assert.match(result.text, /\n\nFind bugs\./);
});

test('preserves line breaks in a numbered list', () => {
  const input = 'Do the following.\n1. Read the file.\n2. Write the test.\n3. Run it.';
  const result = compress(input, { aggressiveness: 'balanced' });
  assert.strictEqual(result.text, input);
});

test('preserves line breaks in a bulleted list', () => {
  const input = 'Requirements:\n- Use TypeScript.\n- Add tests.\n- Keep it small.';
  const result = compress(input, { aggressiveness: 'balanced' });
  assert.strictEqual(result.text, input);
});

test('removing a duplicate line does not leave a blank line behind', () => {
  const input = 'Step one.\nDo the thing carefully.\nStep two.\nDo the thing carefully.\nStep three.';
  const result = compress(input, { aggressiveness: 'balanced' });
  assert.strictEqual(result.text, 'Step one.\nDo the thing carefully.\nStep two.\nStep three.');
  assert.doesNotMatch(result.text, /\n\n/);
});

test('does not substitute into placeholder-shaped text the user typed', () => {
  const input = 'Here is my note ⟦PM0⟧ and code `let a=1;` plus please explain this.';
  const result = compress(input, { aggressiveness: 'balanced' });
  assert.match(result.text, /⟦PM0⟧/, 'the literal token the user typed must survive');
  assert.match(result.text, /`let a=1;`/, 'the real code span must still be restored');
});

test('never leaks an internal placeholder when a URL touches a code span', () => {
  const input = 'The endpoint is https://api.example.com/v1/users`?limit=10` - explain what it returns.';
  const result = compress(input, { aggressiveness: 'balanced' });
  assert.doesNotMatch(result.text, /⟦PM\d+⟧/, 'an internal token leaked into the output');
  assert.match(result.text, /https:\/\/api\.example\.com\/v1\/users/);
  assert.match(result.text, /`\?limit=10`/);
});

test('restores a placeholder nested inside a later-captured span', () => {
  const input = 'Explain `outer ```inner``` tail` for me please.';
  const result = compress(input, { aggressiveness: 'balanced' });
  assert.doesNotMatch(result.text, /⟦PM\d+⟧/);
  assert.match(result.text, /```inner```/);
});

test('matches phrases written with typographic apostrophes', () => {
  const straight = compress("hope you're doing well, summarize this", { aggressiveness: 'balanced' });
  const curly = compress('hope you’re doing well, summarize this', { aggressiveness: 'balanced' });
  assert.strictEqual(curly.text, straight.text);
  assert.strictEqual(curly.text, 'Summarize this');
});

test('tokenizer estimate scales roughly with text length', () => {
  const short = estimateTokens('Hello world');
  const long = estimateTokens('Hello world '.repeat(50));
  assert.ok(long > short * 20);
});

test('compression never increases token count', () => {
  const samples = [
    "I would like you to please help me understand, in order to move forward, due to the fact that I am stuck, what the best approach is.",
    "Hey, can you please review my code? Thanks in advance, I really appreciate it!",
    "Explain quantum computing to a 10 year old."
  ];
  for (const s of samples) {
    const result = compress(s, { aggressiveness: 'aggressive' });
    assert.ok(result.compressedTokens <= result.originalTokens, `Expected compression not to grow tokens for: ${s}`);
  }
});

test('balanced tier compresses newly added wordy phrases', () => {
  const input = "Prior to the release, and subsequent to testing, we are in the process of writing docs. It goes without saying that, as a general rule, we ship by means of small increments.";
  const result = compress(input, { aggressiveness: 'balanced' });
  assert.match(result.text, /\bbefore\b/i);
  assert.match(result.text, /\bafter\b/i);
  assert.doesNotMatch(result.text, /prior to/i);
  assert.doesNotMatch(result.text, /subsequent to/i);
  assert.doesNotMatch(result.text, /in the process of/i);
  assert.doesNotMatch(result.text, /it goes without saying that/i);
});
