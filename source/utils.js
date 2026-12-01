import fs from 'fs';
import util from 'util';

const logFile = fs.openSync('/tmp/ros-blessed.log', 'w');

/** Log to /tmp/ros-blessed.log, since stdout belongs to the UI. */
export const log = (...args) => {
  const textArgs = args.map(arg => (typeof arg == 'object' ?
    util.inspect(arg) : arg));
  fs.writeSync(logFile, textArgs.join(' ') + '\n');
};
