import assert from 'assert';
import { templateFields, setField, formatValue, parseValue, responseJSON }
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

  it('formats and parses values by the type of the template value', () => {
    assert.equal(formatValue('hi'), 'hi');
    assert.equal(formatValue([1, 2]), '[1,2]');
    assert.equal(parseValue('hello world', ''), 'hello world');
    assert.equal(parseValue(' 2.5 ', 0), 2.5);
    assert.throws(() => parseValue('', 0), /not a number/);
    assert.equal(parseValue('true', false), true);
    assert.throws(() => parseValue('yes', false), /not true or false/);
    assert.deepEqual(parseValue('[1, 2]', [0]), [1, 2]);
    assert.throws(() => parseValue('1', [0]), /not a JSON array/);
    assert.throws(() => parseValue('[1,', [0]), /not valid JSON/);
    assert.throws(() => parseValue('[]', {}), /not a JSON object/);
    assert.deepEqual(parseValue('{"a": 1}', {}), {a: 1});
  });

  it('shows typed arrays and BigInts in responses', () => {
    assert.equal(responseJSON({types: new Uint8Array([1, 4]), big: 2n ** 64n}),
      JSON.stringify({types: [1, 4], big: '18446744073709551616'}, null, 2));
  });
});
