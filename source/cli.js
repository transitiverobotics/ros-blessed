#!/usr/bin/env node
import React from 'react';
import { render, Text } from 'ink';
import ROS from './ros.cjs';
import App from './app.js';
import { log } from './utils.js';

const connecting = render(<Text>Connecting to ROS..</Text>);

const ros = new ROS(log, () => {
  connecting.unmount();
  const app = render(<App ros={ros} />);
  app.waitUntilExit().catch(error => log('ui error', error)).finally(() => {
    ros.shutdown();
    process.exit(0);
  });
});
