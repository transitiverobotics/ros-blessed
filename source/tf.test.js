import assert from 'assert';
import { copyForest, lookupTF, transformLines } from './TF.js';

const forest = {
  map: {name: 'map', children: {
    odom: {name: 'odom', children: {
      base_link: {name: 'base_link', children: {}}}}}},
  world: {name: 'world', children: {}},
};

describe('TF helpers', () => {
  it('copies the forest', () => {
    const copy = copyForest(forest);
    assert.deepEqual(copy, forest);
    assert.notEqual(copy.map, forest.map);
    assert.deepEqual(copyForest(undefined), {});
  });

  it('stops copying at cycles', () => {
    const a = {name: 'a', children: {}};
    const b = {name: 'b', children: {a}};
    a.children.b = b;
    assert.deepEqual(copyForest({a}),
      {a: {name: 'a', children: {b: {name: 'b', children: {}}}}});
  });

  it('looks up a TF without letting tf-rosnodejs print', () => {
    const printed = [];
    const consoleLog = console.log;
    console.log = (...args) => printed.push(args);
    try {
      const ros = {getTF: () => { console.log('no path'); }};
      assert.equal(lookupTF(ros, 'a', 'b'), null);
      assert.deepEqual(printed, []);
      assert.deepEqual(lookupTF({getTF: () => ({x: 1})}, 'a', 'b'), {x: 1});
    } finally {
      console.log = consoleLog;
    }
    assert.equal(console.log, consoleLog);
  });

  it('formats a transform', () => {
    const lines = transformLines({translation: {x: 1, y: 2.5, z: 0},
      rotation: {x: 0, y: 0, z: 0, w: 1}});
    assert.equal(lines[0], 'translation  x: 1.000  y: 2.500  z: 0.000');
    assert.equal(lines[1], 'rotation     x: 0.000  y: 0.000  z: 0.000  w: 1.000');
  });
});
