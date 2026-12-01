import React, { useState, useEffect, useMemo } from 'react';
import { Box, Text } from 'ink';
import ScrollList from './ScrollList.js';
import { flattenTree } from './tree.js';
import { log } from './utils.js';

/** Copy of the TF forest ({frame: {name, children}}), which tf-rosnodejs
  keeps changing in place. Stops at cycles (a TF loop, or a re-parented
  frame still listed under its old parent). */
export const copyForest = (forest, seen = new Set()) => Object.fromEntries(
  Object.entries(forest ?? {}).filter(([name]) => !seen.has(name))
    .map(([name, node]) => {
      const inner = new Set(seen).add(name);
      return [name, {name, children: copyForest(node.children, inner)}];
    }));

/** ros.getTF(from, to), or null when there is no transform. tf-rosnodejs
  console.logs when there is no path, which would garble the UI, so we
  silence console.log during the call. */
export const lookupTF = (ros, from, to) => {
  const consoleLog = console.log;
  console.log = () => {};
  try {
    return ros.getTF(from, to) ?? null;
  } finally {
    console.log = consoleLog;
  }
};

const fixed = (n) => (typeof n == 'number' ? n.toFixed(3) : String(n));
const vector = (v, keys) => keys.map(k => `${k}: ${fixed(v?.[k])}`).join('  ');

/** Lines describing a tf-rosnodejs transform. */
export const transformLines = (tf) => [
  `translation  ${vector(tf.translation, ['x', 'y', 'z'])}`,
  `rotation     ${vector(tf.rotation, ['x', 'y', 'z', 'w'])}`,
];

/** TF frame tree, refreshed every second. Enter picks the "from" frame,
  then the "to" frame, and calls onSelect({from, to}). Backspace clears
  "from". */
export function TFTree({ros, onSelect, onSearching}) {
  const [forest, setForest] = useState(() => copyForest(ros.getTFForest()));
  const [from, setFrom] = useState(null);

  useEffect(() => {
    const interval = setInterval(() => {
      try {
        setForest(copyForest(ros.getTFForest()));
      } catch (err) {
        log('failed to update the TF tree', err);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [ros]);

  const lines = useMemo(() => flattenTree(forest), [forest]);

  if (lines.length == 0) {
    return <Text>No TF frames yet (waiting for /tf and /tf_static)..</Text>;
  }

  return <Box flexDirection='column'>
    <ScrollList items={lines} reserved={3}
      getLabel={line => line.node.name} onSearching={onSearching}
      renderItem={(line, selected) => <>
        <Text color='gray'>{line.prefix}</Text>
        <Text inverse={selected}
          color={line.node.name == from ? 'green' : 'white'}>
          {line.node.name}
        </Text>
      </>}
      onSelect={line => {
        if (!from) setFrom(line.node.name);
        else if (line.node.name != from) onSelect({from, to: line.node.name});
      }}
      onKey={(input, key) => (key.backspace || key.delete) && setFrom(null)}
    />
    <Text color='gray'>
      {from ? `From: ${from}, now pick the target frame (Backspace: clear)`
        : 'Enter: pick the source frame'}
    </Text>
  </Box>;
}

/** Live transform between two frames, refreshed every 100 ms. */
export function TFEcho({ros, from, to}) {
  const [tf, setTF] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    const update = () => {
      try {
        const transform = lookupTF(ros, from, to);
        setTF(transform);
        setError(transform ? null : `no transform from ${from} to ${to}`);
      } catch (err) {
        setTF(null);
        setError(String(err?.message ?? err));
      }
    };
    update();
    const interval = setInterval(update, 100);
    return () => clearInterval(interval);
  }, [ros, from, to]);

  return <Box flexDirection='column'>
    <Text color='#aaaa00'>{from} -&gt; {to}</Text>
    {error && <Text color='red'>{error}</Text>}
    {tf && transformLines(tf).map(line => <Text key={line}>{line}</Text>)}
    <Text color='gray'>Esc: back</Text>
  </Box>;
}
