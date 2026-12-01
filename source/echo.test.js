import assert from 'assert';
import { messageLines, rateStats } from './Echo.js';

describe('Echo helpers', () => {
  it('puts the field name on the first line of each field', () => {
    assert.deepEqual(messageLines({data: 'hi', n: 3}), ["data: 'hi'", 'n: 3']);
    const lines = messageLines({pos: {x: 1, y: 2, z: 3, w: 4, a: 5, b: 6, c: 7}});
    assert.match(lines[0], /^pos: /);
    assert.deepEqual(messageLines(null), []);
  });

  it('computes rate and bandwidth', () => {
    assert.deepEqual(rateStats([], [], 0), {hz: 0, kbps: null});
    const {hz, kbps} = rateStats([0, 500], [1000, 1000], 1000);
    assert.equal(hz, 2);
    assert.equal(kbps, 2);
    // ROS 2 gives no sizes
    assert.equal(rateStats([0, 500], [undefined, undefined], 1000).kbps, null);
  });
});
