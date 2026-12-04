import { useState, useEffect } from 'react';
import { useStdout } from 'ink';

const ENTER_ALT_SCREEN = '\u001B[?1049h\u001B[H';
const LEAVE_ALT_SCREEN = '\u001B[?1049l';
const SHOW_CURSOR = '\u001B[?25h';

/** Terminal size, updated on resize. */
export const useTerminalSize = () => {
  const {stdout} = useStdout();
  const get = () => ({rows: stdout.rows || 24, columns: stdout.columns || 80});
  const [size, setSize] = useState(get);
  useEffect(() => {
    const onResize = () => setSize(get());
    stdout.on('resize', onResize);
    return () => stdout.off('resize', onResize);
  }, [stdout]);
  return size;
};

/** Switch to the terminal's alternate screen (like vim or less), so the
  UI fills the terminal and the shell is restored as it was on exit.
  Returns a function that leaves it; it is also called on exit, on
  SIGINT/SIGTERM/SIGHUP and on uncaught errors. Does nothing when stdout
  is not a terminal. */
export const enterFullScreen = (stdout = process.stdout, proc = process) => {
  if (!stdout.isTTY) return () => {};
  let active = true;
  const leave = () => {
    if (!active) return;
    active = false;
    stdout.write(SHOW_CURSOR + LEAVE_ALT_SCREEN);
  };
  stdout.write(ENTER_ALT_SCREEN);
  proc.on('exit', leave);
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    proc.once(signal, () => {
      leave();
      proc.exit(128 + {SIGHUP: 1, SIGINT: 2, SIGTERM: 15}[signal]);
    });
  }
  const onError = (error) => {
    leave();
    console.error(error);
    proc.exit(1);
  };
  proc.on('uncaughtException', onError);
  proc.on('unhandledRejection', onError);
  return leave;
};

/** Run fn (e.g., an external editor) on the normal screen with the
  terminal in normal (cooked) mode, then return to the alternate screen.
  The UI redraws on its next render. */
export const outsideFullScreen = (fn, stdout = process.stdout,
  stdin = process.stdin) => {
  if (!stdout.isTTY) return fn();
  stdout.write(SHOW_CURSOR + LEAVE_ALT_SCREEN);
  stdin.setRawMode?.(false);
  try {
    return fn();
  } finally {
    stdin.setRawMode?.(true);
    stdout.write(ENTER_ALT_SCREEN);
  }
};
