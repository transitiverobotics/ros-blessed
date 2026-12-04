import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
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
    assert.match(lastFrame(), /"a": 0,\s+"b": 0/);
    assert.match(lastFrame(), /e: edit request  c: call/);
    unmount();
  });

  it('edits the request in $EDITOR and calls the service with it', async () => {
    let called;
    const ros = {...fakeROS, callService: async (service, request) => {
      called = request;
      return {success: true, response: {sum: request.a + request.b}};
    }};
    // an "editor" that sets a to 2 and b to 40
    const editor = path.join(os.tmpdir(), 'ros-blessed-test-editor.cjs');
    fs.writeFileSync(editor, `require('fs').writeFileSync(process.argv[2],
      '{"a": 2, "b": 40}')`);
    const saved = {EDITOR: process.env.EDITOR, VISUAL: process.env.VISUAL};
    process.env.EDITOR = `node ${editor}`;
    delete process.env.VISUAL;
    try {
      const {lastFrame, stdin, unmount} = render(<App ros={ros} />);
      for (const key of ['2', '\r', 'e']) {
        stdin.write(key);
        await tick();
      }
      assert.match(lastFrame(), /"a": 2, "b": 40/);
      stdin.write('c');
      await tick();
      assert.deepEqual(called, {a: 2, b: 40});
      assert.match(lastFrame(), /"sum": 42/);
      unmount();
    } finally {
      Object.assign(process.env, saved);
      if (saved.VISUAL === undefined) delete process.env.VISUAL;
      if (saved.EDITOR === undefined) delete process.env.EDITOR;
    }
  });

  it('shows invalid JSON from the editor as an error', async () => {
    const editor = path.join(os.tmpdir(), 'ros-blessed-test-editor2.cjs');
    fs.writeFileSync(editor,
      `require('fs').writeFileSync(process.argv[2], '{"a": ')`);
    const saved = process.env.EDITOR;
    process.env.EDITOR = `node ${editor}`;
    try {
      const {lastFrame, stdin, unmount} = render(<App ros={fakeROS} />);
      for (const key of ['2', '\r', 'e']) {
        stdin.write(key);
        await tick();
      }
      assert.match(lastFrame(), /JSON/);
      unmount();
    } finally {
      saved === undefined ? delete process.env.EDITOR :
        process.env.EDITOR = saved;
    }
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
