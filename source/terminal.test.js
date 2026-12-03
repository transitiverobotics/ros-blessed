import assert from 'assert';
import { EventEmitter } from 'events';
import { enterFullScreen } from './terminal.js';

const fakeStdout = (isTTY) => {
  const out = {isTTY, written: '', write: s => { out.written += s; }};
  return out;
};

const fakeProcess = () => {
  const proc = new EventEmitter();
  proc.exit = code => { proc.exitCode = code; };
  return proc;
};

describe('full screen', () => {
  it('switches to the alternate screen and back, once', () => {
    const stdout = fakeStdout(true);
    const proc = fakeProcess();
    const leave = enterFullScreen(stdout, proc);
    assert.match(stdout.written, /\x1b\[\?1049h/);
    leave();
    proc.emit('exit');
    assert.equal(stdout.written.match(/\x1b\[\?1049l/g).length, 1);
  });

  it('restores the terminal on signals and errors', () => {
    for (const event of ['SIGINT', 'SIGTERM', 'uncaughtException']) {
      const stdout = fakeStdout(true);
      const proc = fakeProcess();
      enterFullScreen(stdout, proc);
      const consoleError = console.error;
      console.error = () => {};
      try {
        proc.emit(event, new Error('boom'));
      } finally {
        console.error = consoleError;
      }
      assert.match(stdout.written, /\x1b\[\?1049l/, event);
      assert.ok(proc.exitCode > 0, event);
    }
  });

  it('does nothing when stdout is not a terminal', () => {
    const stdout = fakeStdout(false);
    enterFullScreen(stdout, fakeProcess())();
    assert.equal(stdout.written, '');
  });
});
