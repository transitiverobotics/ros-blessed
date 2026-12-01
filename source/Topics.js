import React, { useState, useEffect, useMemo } from 'react';
import { Text } from 'ink';
import ScrollList from './ScrollList.js';
import { topicsToTree, flattenTree, allParentKeys } from './tree.js';

/** Topic tree: topics split on '/', starting collapsed.
  ←/→ or +/- toggle a sub-tree, '/' searches, Enter on a topic calls
  onSelect(topicName). */
export default function Topics({ros, onSelect, onSearching}) {
  const [tree, setTree] = useState(null);
  const [collapsed, setCollapsed] = useState(new Set());
  const [error, setError] = useState(null);

  useEffect(() => {
    let mounted = true;
    ros.getTopics().then(({topics}) => {
      if (!mounted) return;
      const newTree = topicsToTree(topics.map(t => t.name));
      setCollapsed(new Set(allParentKeys(newTree)));
      setTree(newTree);
    }).catch(err => mounted && setError(err.message));
    return () => { mounted = false; };
  }, [ros]);

  const lines = useMemo(() => tree ? flattenTree(tree, collapsed) : [],
    [tree, collapsed]);

  if (error) return <Text color='red'>Failed to get topics: {error}</Text>;
  if (!tree) return <Text>Loading topics..</Text>;
  if (lines.length == 0) return <Text>No topics.</Text>;

  const toggle = (line) => {
    if (!line?.hasChildren) return;
    setCollapsed(current => {
      const copy = new Set(current);
      copy.has(line.key) ? copy.delete(line.key) : copy.add(line.key);
      return copy;
    });
  };

  return <ScrollList
    items={lines}
    getLabel={line => line.node.name}
    onSearching={onSearching}
    renderItem={(line, selected) => <>
      <Text color='gray'>{line.prefix}</Text>
      <Text bold inverse={selected}
        color={line.node.topic ? 'white' : 'gray'}>{line.node.name}</Text>
      {line.collapsed && <Text color='gray'> [+]</Text>}
    </>}
    onSelect={line => line.node.topic && onSelect?.('/' + line.key)}
    onKey={(input, key, line) => {
      if (key.leftArrow || key.rightArrow || input == '+' || input == '-') {
        toggle(line);
      }
    }}
  />;
}
