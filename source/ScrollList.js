import React, { useState, useEffect, useRef } from 'react';
import { Box, Text, useInput, useStdout } from 'ink';

/** Number of terminal rows, updated on resize. */
const useRows = () => {
  const {stdout} = useStdout();
  const [rows, setRows] = useState(stdout.rows || 24);
  useEffect(() => {
    const onResize = () => setRows(stdout.rows || 24);
    stdout.on('resize', onResize);
    return () => stdout.off('resize', onResize);
  }, [stdout]);
  return rows;
};

/** A keyboard-driven list that only renders the rows that fit on screen.
  Scrolling follows chfritz/lineselect: keep the cursor in view by
  rendering items.slice(offset, offset + visibleRows).

  Keys: ↑↓, PgUp/PgDn, Home/End move; Enter selects; '/' starts a search
  (typed text jumps to the first match, Enter keeps the position, Esc
  cancels). While searching, all keys go to the search, so the app's
  hotkeys are disabled via onSearching(true/false).

  Props:
  - items: array of anything
  - renderItem(item, selected): returns the Text content for a row
  - getLabel(item): text to search in; omit to disable search
  - onSelect(item): called on Enter
  - onKey(input, key, item): called for other keys
  - onSearching(bool): called when search mode starts or ends
  - reserved: rows used by the rest of the UI (tab bar, status line)
*/
export default function ScrollList({items, renderItem, getLabel, onSelect,
  onKey, onSearching, reserved = 3}) {

  const [cursor, setCursor] = useState(0);
  const [search, setSearchState] = useState(null); // null = not searching
  // Keys can arrive faster than React re-renders (e.g., pasted or fast
  // typing), so keep the current search in a ref the input handler reads.
  const searchRef = useRef(null);
  const setSearch = (value) => {
    searchRef.current = value;
    setSearchState(value);
  };
  const rows = useRows();
  const visibleRows = Math.max(1, rows - reserved);

  // keep cursor valid when the list shrinks, e.g., after collapsing
  useEffect(() => {
    if (cursor > items.length - 1) setCursor(Math.max(0, items.length - 1));
  }, [items.length]);

  const setSearching = (value) => {
    setSearch(value);
    onSearching?.(value !== null);
  };

  const jumpTo = (query) => {
    const index = items.findIndex(item => getLabel(item).includes(query));
    if (index >= 0) setCursor(index);
  };

  useInput((input, key) => {
    const last = items.length - 1;
    const search = searchRef.current;
    if (key.upArrow) setCursor(c => Math.max(0, c - 1));
    else if (key.downArrow) setCursor(c => Math.min(last, c + 1));
    else if (key.pageUp) setCursor(c => Math.max(0, c - visibleRows));
    else if (key.pageDown) setCursor(c => Math.min(last, c + visibleRows));
    else if (key.home) setCursor(0);
    else if (key.end) setCursor(last);
    else if (search !== null) {
      if (key.return || key.escape) {
        setSearching(null);
      } else if (key.backspace || key.delete) {
        const next = search.slice(0, -1);
        setSearch(next);
        next && jumpTo(next);
      } else if (input && !key.ctrl && !key.meta) {
        setSearch(search + input);
        jumpTo(search + input);
      }
    }
    else if (key.return) items[cursor] && onSelect?.(items[cursor]);
    else if (input == '/' && getLabel) setSearching('');
    else onKey?.(input, key, items[cursor]);
  });

  // same as lineselect: scroll once the cursor gets close to the bottom
  const margin = Math.min(3, visibleRows - 1);
  const offset = Math.max(0, Math.min(cursor - visibleRows + 1 + margin,
    items.length - visibleRows));

  return <Box flexDirection='column'>
    {items.slice(offset, offset + visibleRows).map((item, i) =>
      <Text key={offset + i} wrap='truncate'>
        {renderItem(item, offset + i == cursor)}
      </Text>
    )}
    {search !== null && <Text color='cyan'>/{search}</Text>}
  </Box>;
}
