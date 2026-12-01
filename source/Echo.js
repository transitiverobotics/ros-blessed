import React, { useState, useEffect } from 'react';
import { Box, Text } from 'ink';
import util from 'util';
import ScrollList from './ScrollList.js';
import Queue from './queue.js';
import { log } from './utils.js';

/** Message as lines: each field inspected, the field name on its first line. */
export const messageLines = (data) => {
  const lines = [];
  for (const [key, value] of Object.entries(data ?? {})) {
    util.inspect(value, {depth: 4}).split('\n').forEach((line, i) =>
      lines.push(i == 0 ? `${key}: ${line}` : line));
  }
  return lines;
};

/** Rate (Hz) and bandwidth (KB/s, null when sizes are unknown, as on ROS 2)
  from the receive times and sizes of the last messages. */
export const rateStats = (times, sizes, now) => {
  if (times.length == 0) return {hz: 0, kbps: null};
  const seconds = (now - times[0]) / 1e3;
  const hz = times.length > 1 && seconds > 0 ? times.length / seconds : 0;
  const known = sizes.filter(size => typeof size == 'number');
  const kbps = known.length > 0 && seconds > 0 ?
    known.reduce((sum, size) => sum + size, 0) / seconds / 1e3 : null;
  return {hz, kbps};
};

const format = (number) => number.toLocaleString(undefined,
  {maximumFractionDigits: 1});

/** Live echo of one topic: type, rate, bandwidth and the latest message
  (scrollable). */
export default function Echo({ros, topic, onSearching}) {
  const [message, setMessage] = useState(null);
  const [type, setType] = useState(null);
  const [stats, setStats] = useState({hz: 0, kbps: null});
  const [error, setError] = useState(null);

  useEffect(() => {
    let mounted = true;
    const times = new Queue(50);
    const sizes = new Queue(50);

    const subscribed = ros.subscribe(topic, (data, msgType, size) => {
      if (!mounted) return;
      times.add(Date.now());
      sizes.add(size);
      setType(msgType);
      setMessage(data);
    }).catch(err => {
      log('failed to subscribe to', topic, err);
      mounted && setError(String(err?.message ?? err));
      return null;
    });

    const interval = setInterval(() =>
      setStats(rateStats(times, sizes, Date.now())), 1000);

    return () => {
      mounted = false;
      clearInterval(interval);
      // Once subscribing has finished, end just this subscription (not the
      // whole topic, which another screen may be subscribed to as well).
      subscribed.then(handle => {
        try {
          handle?.shutdown();
        } catch (err) {
          log('failed to unsubscribe from', topic, err);
        }
      });
    };
  }, [ros, topic]);

  const lines = messageLines(message);
  // tab bar, info line, error line
  const reserved = error ? 3 : 2;

  return <Box flexDirection='column'>
    <Text color='#aaaa00' wrap='truncate'>
      Topic: {topic}  Type: {type ?? '?'}  {format(stats.hz)} Hz
      {stats.kbps !== null && `  ${format(stats.kbps)} KB/s`}
    </Text>
    {error && <Text color='red'>{error}</Text>}
    {error ? null : message === null ?
      <Text>Waiting for messages..</Text> :
      <ScrollList items={lines} reserved={reserved}
        getLabel={line => line} onSearching={onSearching}
        renderItem={(line, selected) =>
          <Text inverse={selected}>{line}</Text>} />}
  </Box>;
}
