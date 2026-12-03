import React, { useState, useRef } from 'react';
import { Box, Text, useInput, useApp } from 'ink';
import Topics from './Topics.js';
import { useTerminalSize } from './terminal.js';
import Echo from './Echo.js';
import { Services, ServiceCall } from './Services.js';
import { TFTree, TFEcho } from './TF.js';

const TABS = [
  {key: '1', name: 'topics'},
  {key: '2', name: 'services'},
  {key: '3', name: 'TF'},
];

function TabBar({active}) {
  return <Box>
    {TABS.map(tab =>
      <Text key={tab.key} backgroundColor='#202020'
        color={tab.name == active ? '#00ff00' : 'white'}>
        {' '}{tab.key}:{tab.name}{' '}
      </Text>
    )}
  </Box>;
}

/** The ros-blessed UI: a tab bar (number keys) and the active screen. */
export default function App({ros}) {
  const [tab, setTab] = useState(null);
  // the topic or service opened from the list on the current tab
  const [detail, setDetail] = useState(null);
  // While a list is searching, keys go to the search, not to the hotkeys.
  // A ref, not state, so keys typed right after '/' already see it.
  const searching = useRef(false);
  // Clear the flag only after the current key is handled: the Esc that
  // ends a search must not also leave the screen or quit. The token makes
  // sure a clear doesn't undo a search or edit started in the meantime.
  const searchToken = useRef(0);
  const setSearching = (value) => {
    const token = ++searchToken.current;
    if (value) searching.current = true;
    else setImmediate(() =>
      token == searchToken.current && (searching.current = false));
  };
  const {exit} = useApp();

  useInput((input, key) => {
    if (searching.current) return;
    if (key.escape && detail) {
      setDetail(null); // back to the list
      return;
    }
    if (input == 'q' || key.escape) {
      exit();
      return;
    }
    const next = TABS.find(t => t.key == input);
    if (next) {
      setTab(next.name);
      setDetail(null);
    }
  });

  let body;
  if (tab == 'topics' && detail) {
    body = <Echo key={detail} ros={ros} topic={detail}
      onSearching={setSearching} />;
  } else if (tab == 'topics') {
    body = <Topics ros={ros} onSelect={setDetail} onSearching={setSearching} />;
  } else if (tab == 'services' && detail) {
    body = <ServiceCall key={detail} ros={ros} name={detail}
      onSearching={setSearching} />;
  } else if (tab == 'services') {
    body = <Services ros={ros} onSelect={setDetail}
      onSearching={setSearching} />;
  } else if (tab == 'TF' && detail) {
    body = <TFEcho key={`${detail.from} ${detail.to}`} ros={ros}
      from={detail.from} to={detail.to} />;
  } else if (tab == 'TF') {
    body = <TFTree ros={ros} onSelect={setDetail}
      onSearching={setSearching} />;
  } else {
    body = <Text>Select a tab (using number keys) to get started. q quits.</Text>;
  }

  // Fill the terminal, except the last row: when the output is as tall as
  // the terminal, Ink clears and redraws all of it on every render, which
  // flickers.
  const {rows, columns} = useTerminalSize();
  return <Box flexDirection='column' height={Math.max(1, rows - 1)}
    width={columns} overflow='hidden'>
    <TabBar active={tab} />
    {body}
  </Box>;
}
