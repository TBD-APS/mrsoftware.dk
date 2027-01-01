import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readRoomRichText, roomRichPlain, roomRichValue } from '../cms/room-browser/room-rich-text.js';
import { roomModulesVersion, validRoomBlock } from '../cms/room-browser/room-contract.js';

const italic = text => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text, marks: [{ type: 'italic' }] }] }] });
const story = (heading, body) => ({
  id: '11111111-1111-4111-8111-111111111111', kind: 'story',
  da: { heading, body }, en: { heading, body },
});

test('a plain string is read as one paragraph', () => {
  assert.equal(roomRichPlain(readRoomRichText('En enkel morgen', 'heading', 100)), 'En enkel morgen');
  assert.equal(validRoomBlock(story('En enkel morgen', 'Brødtekst')), true);
});

test('headings allow italic and refuse bold, lists, HTML, colour and font size', () => {
  assert.equal(roomRichValue(italic('Rolig'), 'heading', 100), true);
  assert.equal(validRoomBlock(story(italic('Rolig'), 'Brødtekst')), true);
  assert.equal(roomModulesVersion([story(italic('Rolig'), 'Brødtekst')]), 7);
  assert.equal(readRoomRichText({ type: 'doc', content: [{ type: 'paragraph', content: [
    { type: 'text', text: 'Fed', marks: [{ type: 'bold' }] },
  ] }] }, 'heading', 100), null);
  assert.equal(readRoomRichText('<b>Fed</b>', 'body', 500), null);
  assert.equal(readRoomRichText({ type: 'doc', content: [{ type: 'paragraph', content: [
    { type: 'text', text: 'Rød', marks: [{ type: 'textStyle', color: '#f00' }] },
  ] }] }, 'body', 500), null);
  assert.equal(readRoomRichText({ type: 'doc', content: [{ type: 'paragraph', content: [
    { type: 'text', text: 'Stor', marks: [{ type: 'bold', fontSize: '24px' }] },
  ] }] }, 'body', 500), null);
});

test('body text allows bold, italic, internal links and lists', () => {
  const body = { type: 'doc', content: [
    { type: 'paragraph', content: [
      { type: 'text', text: 'Fed', marks: [{ type: 'bold' }] },
      { type: 'text', text: 'link', marks: [{ type: 'link', path: '/products' }] },
    ] },
    { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Et punkt' }] }] }] },
  ] };
  assert.equal(validRoomBlock(story('Overskrift', body)), true);
  assert.equal(readRoomRichText({ type: 'doc', content: [{ type: 'paragraph', content: [
    { type: 'text', text: 'Ud', marks: [{ type: 'link', path: 'https://example.invalid' }] },
  ] }] }, 'body', 500), null);
});
