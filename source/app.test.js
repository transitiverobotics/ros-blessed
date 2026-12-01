import assert from 'assert';
import React from 'react';
import { render } from 'ink-testing-library';
import App from './app.js';

const fakeROS = {
  getTopics: async () => ({topics: [
    {name: '/a/b', type: 'std_msgs/msg/String'},
    {name: '/rosout', type: 'rcl_interfaces/msg/Log'},
  ]}),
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
    assert.match(lastFrame(), /services screen/);
    unmount();
  });

  it('shows a placeholder for screens not ported yet', async () => {
    const {lastFrame, stdin, unmount} = render(<App ros={fakeROS} />);
    stdin.write('2');
    await tick();
    assert.match(lastFrame(), /services screen is not ported/);
    unmount();
  });
});
