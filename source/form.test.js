import assert from 'assert';
import { templateFields, setField, formatValue, parseValue, editLine,
  plainTemplate,
  responseJSON }
  from './form.js';

describe('request form helpers', () => {
  it('lists the leaves of a template', () => {
    const template = {pose: {x: 1.0001, y: 1.0001}, name: '', ids: [0],
      empty: {}};
    assert.deepEqual(templateFields(template), [
      {path: ['pose', 'x'], value: 1.0001},
      {path: ['pose', 'y'], value: 1.0001},
      {path: ['name'], value: ''},
      {path: ['ids'], value: [0]},
      {path: ['empty'], value: {}},
    ]);
    assert.deepEqual(templateFields({}), []);
  });

  it('sets a nested field without changing the original', () => {
    const template = {pose: {x: 0, y: 0}, name: ''};
    const changed = setField(template, ['pose', 'x'], 3);
    assert.deepEqual(changed, {pose: {x: 3, y: 0}, name: ''});
    assert.equal(template.pose.x, 0);
  });

  it('formats values as JSON and parses them with a type check', () => {
    assert.equal(formatValue('hi'), '"hi"');
    assert.equal(formatValue([1, 2]), '[1,2]');
    assert.equal(parseValue('"hello world"', ''), 'hello world');
    assert.throws(() => parseValue('hello', ''), /not valid JSON/);
    assert.equal(parseValue(' 2.5 ', 0), 2.5);
    assert.throws(() => parseValue('"2"', 0), /is not a number/);
    assert.equal(parseValue('true', false), true);
    assert.deepEqual(parseValue('[1, 2]', [0]), [1, 2]);
    assert.throws(() => parseValue('1', [0]), /is not an array/);
    assert.throws(() => parseValue('[]', {}), /is not an object/);
    assert.deepEqual(parseValue('{"a": 1}', {}), {a: 1});
  });

  it('edits a line with a cursor', () => {
    const key = (k) => ({[k]: true});
    let state = {text: '1.0', cursor: 3};
    state = editLine(state, '', key('home'));
    assert.deepEqual(state, {text: '1.0', cursor: 0});
    state = editLine(state, '', key('rightArrow'));
    state = editLine(state, '', key('delete')); // Backspace in Ink
    state = editLine(state, '2', {});
    assert.deepEqual(state, {text: '2.0', cursor: 1});
    state = editLine(state, 'd', {ctrl: true}); // delete at the cursor
    assert.deepEqual(state, {text: '20', cursor: 1});
    state = editLine(state, 'e', {ctrl: true});
    assert.deepEqual(state, {text: '20', cursor: 2});
    assert.deepEqual(editLine(state, '', key('rightArrow')), state);
    assert.deepEqual(editLine({text: 'a', cursor: 0}, '', key('backspace')),
      {text: 'a', cursor: 0});
    assert.equal(editLine(state, '', key('upArrow')), null);
    // keys that arrived together: Backspace, then 7; control chars dropped
    assert.deepEqual(editLine({text: '1.0', cursor: 1}, '\x7f7\x01', {}),
      {text: '7.0', cursor: 1});
  });

  it('shows typed arrays and BigInts in responses', () => {
    assert.equal(responseJSON({types: new Uint8Array([1, 4]), big: 2n ** 64n}),
      JSON.stringify({types: [1, 4], big: '18446744073709551616'}, null, 2));
  });

  it('turns typed arrays and BigInts in a template into plain JSON', () => {
    const template = plainTemplate({data: new Uint8Array([0]), id: 5n,
      nested: {values: new Float64Array([1.5])}});
    assert.deepEqual(template, {data: [0], id: 5, nested: {values: [1.5]}});
    assert.deepEqual(templateFields(template).map(f => f.path.join('.')),
      ['data', 'id', 'nested.values']);
    assert.deepEqual(parseValue('[1, 2]', template.data), [1, 2]);
  });
});
