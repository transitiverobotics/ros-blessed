import assert from 'assert';
import React from 'react';
import { render } from 'ink-testing-library';
import App from './app.js';

const fakeROS = {
  getTopics: async () => ({topics: [
    {name: '/a/b', type: 'std_msgs/msg/String'},
    {name: '/rosout', type: 'rcl_interfaces/msg/Log'},
  ]}),
  getServices: async () => ['/talker/trigger', '/add_two_ints'],
  getService: async (name) => name == '/add_two_ints' ?
    {name, type: 'example_interfaces/srv/AddTwoInts', template: {a: 0, b: 0}} :
    {name, type: 'std_srvs/srv/Trigger', template: {}},
  callService: async () => ({success: true, message: 'hello'}),
  getTFForest: () => ({map: {name: 'map', children: {
    odom: {name: 'odom', children: {}}}}}),
  getTF: () => ({translation: {x: 1, y: 2, z: 0},
    rotation: {x: 0, y: 0, z: 0, w: 1}}),
  subscribed: [],
  async subscribe(topic, callback) {
    this.subscribed.push(topic);
    this.callback = callback;
    return {shutdown: () => {
      this.subscribed = this.subscribed.filter(t => t != topic);
    }};
  },
};

const tick = () => new Promise(resolve => setTimeout(resolve, 50));
const DOWN = '\u001B[B';
const RIGHT = '\u001B[C';

describe('App', () => {
  it('shows the tab bar and the collapsed topic tree', async () => {
    const {lastFrame, stdin, unmount} = render(<App ros={fakeROS} />);
    assert.match(lastFrame(), /1:topics.*2:services.*3:TF/);
    assert.match(lastFrame(), /Select a tab/);

    stdin.write('1');
    await tick();
    assert.match(lastFrame(), /├── a \[\+\]/);
    assert.match(lastFrame(), /└── rosout/);
    assert.doesNotMatch(lastFrame(), /── b/);

    stdin.write(RIGHT); // expand 'a'
    await tick();
    assert.match(lastFrame(), /│   └── b/);

    stdin.write(DOWN);
    await tick();
    stdin.write('\r'); // select /a/b
    await tick();
    assert.match(lastFrame(), /Topic: \/a\/b/);
    unmount();
  });

  it('echoes the selected topic and unsubscribes on Esc', async () => {
    await tick(); // let earlier tests finish unsubscribing
    fakeROS.subscribed = [];
    const {lastFrame, stdin, unmount} = render(<App ros={fakeROS} />);
    stdin.write('1');
    await tick();
    stdin.write(RIGHT);
    await tick();
    stdin.write(DOWN);
    await tick();
    stdin.write('\r');
    await tick();
    assert.deepEqual(fakeROS.subscribed, ['/a/b']);
    assert.match(lastFrame(), /Waiting for messages/);

    fakeROS.callback({data: 'hello'}, 'std_msgs/msg/String', undefined);
    await tick();
    assert.match(lastFrame(), /Type: std_msgs\/msg\/String/);
    assert.match(lastFrame(), /data: 'hello'/);
    assert.doesNotMatch(lastFrame(), /KB\/s/); // no sizes on ROS 2

    stdin.write('\u001B'); // back to the tree
    await tick();
    assert.deepEqual(fakeROS.subscribed, []);
    assert.match(lastFrame(), /rosout/);
    unmount();
  });

  it('searches with / without triggering hotkeys', async () => {
    const {lastFrame, stdin, unmount} = render(<App ros={fakeROS} />);
    stdin.write('1');
    await tick();
    // written in one go, like fast typing: no key may get lost
    stdin.write('/');
    for (const ch of 'rosq1') stdin.write(ch);
    await tick();
    // 'q' and '1' went into the search: app still running, still on topics
    assert.match(lastFrame(), /\/rosq1/);
    assert.match(lastFrame(), /rosout/);
    stdin.write('\u001B'); // Esc ends the search
    await tick();
    assert.doesNotMatch(lastFrame(), /\/rosq1/);
    stdin.write('2'); // hotkeys work again
    await tick();
    assert.match(lastFrame(), /\/talker\/trigger/);
    unmount();
  });

  it('shows the TF tree', async () => {
    const {lastFrame, stdin, unmount} = render(<App ros={fakeROS} />);
    stdin.write('3');
    await tick();
    assert.match(lastFrame(), /└── map/);
    unmount();
  });

  it('lists services and calls one without arguments', async () => {
    const {lastFrame, stdin, unmount} = render(<App ros={fakeROS} />);
    stdin.write('2');
    await tick();
    // sorted
    assert.match(lastFrame(), /\/add_two_ints[\s\S]*\/talker\/trigger/);
    stdin.write(DOWN);
    await tick();
    stdin.write('\r');
    await tick();
    assert.match(lastFrame(), /Type: std_srvs\/srv\/Trigger/);
    assert.match(lastFrame(), /"message": "hello"/);
    stdin.write('\u001B'); // back to the list
    await tick();
    assert.match(lastFrame(), /\/add_two_ints/);
    stdin.write('\r'); // needs arguments: shows the request
    await tick();
    assert.match(lastFrame(), /"a": 0,/);
    assert.match(lastFrame(), /"b": 0/);
    assert.match(lastFrame(), /Ctrl-S: call/);
    unmount();
  });

  it('edits the request in place and calls the service again', async () => {
    const calls = [];
    const ros = {...fakeROS, callService: async (service, request) => {
      calls.push(request);
      return {success: true, response: {sum: request.a + request.b}};
    }};
    const {lastFrame, stdin, unmount} = render(<App ros={ros} />);
    const type = async (...keys) => {
      for (const k of keys) {
        stdin.write(k);
        await tick();
      }
    };
    const LEFT = '\u001B[D', BACKSPACE = '\u007F', CTRL_S = '\u0013';
    await type('2', '\r'); // /add_two_ints
    // the cursor starts at the end: `{ "a": 0, "b": 0 }`; change b to 4
    await type(LEFT, LEFT, BACKSPACE, '4');
    await type(CTRL_S);
    assert.deepEqual(calls, [{a: 0, b: 4}]);
    assert.match(lastFrame(), /"sum": 4/);
    // still in the editor: q is text, not quit
    await type(BACKSPACE, '2', 'q'); // the cursor is after the 4
    assert.match(lastFrame(), /"b": 2q/);
    await type(BACKSPACE, CTRL_S);
    assert.deepEqual(calls[1], {a: 0, b: 2});
    assert.match(lastFrame(), /"sum": 2/);
    unmount();
  });

  it('replaces a character with Delete, without shifting the line', async () => {
    let called;
    const ros = {...fakeROS, callService: async (service, request) => {
      called = request;
      return {success: true, response: {}};
    }};
    const {lastFrame, stdin, unmount} = render(<App ros={ros} />);
    const UP = '\u001B[A', HOME = '\u001B[H', DELETE = '\u001B[3~';
    for (const k of ['2', '\r', UP, HOME, ...Array(7).fill('\u001B[C')]) {
      stdin.write(k);
      await tick();
    }
    // the cursor is on the 0 of `  "b": 0`, drawn over it, not before it
    assert.match(lastFrame(), /^ {2}"b": 0$/m);
    for (const k of [DELETE, '5', '\u0013']) {
      stdin.write(k);
      await tick();
    }
    assert.deepEqual(called, {a: 0, b: 5});
    unmount();
  });

  it('handles keys that arrive together, like Backspace and a digit', async () => {
    let called;
    const ros = {...fakeROS, callService: async (service, request) => {
      called = request;
      return {success: true, response: {}};
    }};
    const {stdin, unmount} = render(<App ros={ros} />);
    // up to the `  "b": 0` line (column 1), then right to its end
    const RIGHT = '\u001B[C';
    for (const k of ['2', '\r', '\u001B[A', ...Array(7).fill(RIGHT)]) {
      stdin.write(k);
      await tick();
    }
    stdin.write('\u007F7\u0013'); // Backspace, 7, Ctrl-S in one chunk
    await tick();
    assert.deepEqual(called, {a: 0, b: 7});
    unmount();
  });

  it('shows invalid JSON as an error and Esc goes back', async () => {
    const {lastFrame, stdin, unmount} = render(<App ros={fakeROS} />);
    for (const k of ['2', '\r', '\u007F', '\u0013']) {
      stdin.write(k);
      await tick();
    }
    assert.match(lastFrame(), /invalid JSON/);
    stdin.write('\u001B');
    await tick();
    assert.match(lastFrame(), /\/talker\/trigger/); // the list
    unmount();
  });

  it('shows a failed service call as an error', async () => {
    const failing = {...fakeROS,
      callService: async () => ({success: false, error: 'timeout'})};
    const {lastFrame, stdin, unmount} = render(<App ros={failing} />);
    stdin.write('2');
    await tick();
    stdin.write(DOWN);
    await tick();
    stdin.write('\r');
    await tick();
    assert.match(lastFrame(), /call failed: timeout/);
    unmount();
  });

  it('shows the transform between two picked frames', async () => {
    const {lastFrame, stdin, unmount} = render(<App ros={fakeROS} />);
    stdin.write('3');
    await tick();
    assert.match(lastFrame(), /    └── odom/);
    stdin.write('\r'); // from: map
    await tick();
    assert.match(lastFrame(), /From: map/);
    stdin.write(DOWN);
    await tick();
    stdin.write('\r'); // to: odom
    await tick();
    assert.match(lastFrame(), /map -> odom/);
    assert.match(lastFrame(), /translation  x: 1.000  y: 2.000  z: 0.000/);
    stdin.write('\u001B'); // back to the tree
    await tick();
    assert.match(lastFrame(), /Enter: pick the source frame/);
    unmount();
  });

  it('fills the terminal', async () => {
    const {lastFrame, unmount} = render(<App ros={fakeROS} />);
    await tick();
    // ink-testing-library's stdout has 100 columns; rows default to 24
    assert.equal(lastFrame().split('\n').length, 23);
    unmount();
  });
});
