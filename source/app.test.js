import assert from 'assert';
import React from 'react';
import { render } from 'ink-testing-library';
import App from './app.js';

const fakeROS = {
  getTopics: async () => ({topics: [
    {name: '/a/b', type: 'std_msgs/msg/String'},
    {name: '/rosout', type: 'rcl_interfaces/msg/Log'},
  ]}),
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
