/** Pure helpers for the tree view, kept free of React so they're easy to test. */

const hasChildren = (node) =>
  node.children && Object.keys(node.children).length > 0;

/** Turn ['/a/b', '/a/c', '/d'] into a nested {name, children, topic} object,
  splitting on '/'. Leaves are marked with `topic: true`. */
export const topicsToTree = (names) => {
  // no prototype, so topics named e.g. 'constructor' work
  const tree = Object.create(null);
  [...names].sort().forEach(name => {
    let level = tree;
    const parts = name.split('/').slice(1);
    parts.forEach((part, i) => {
      level[part] ||= {name: part, children: Object.create(null)};
      if (i == parts.length - 1) level[part].topic = true;
      level = level[part].children;
    });
  });
  return tree;
};

/** Flatten a tree into the lines to show, skipping collapsed sub-trees.
  `collapsed` is a Set of path keys ('a/b'). Each line is
  {prefix, node, path, key, hasChildren, collapsed}, e.g.:
    ├── a [+]
    └── d
*/
export const flattenTree = (tree, collapsed = new Set()) => {
  const lines = [];
  const walk = (nodes, indent, path) => {
    nodes.forEach((node, i) => {
      const last = i == nodes.length - 1;
      const nodePath = path.concat(node.name);
      const key = nodePath.join('/');
      const isCollapsed = collapsed.has(key);
      lines.push({
        prefix: indent + (last ? '└── ' : '├── '),
        node,
        path: nodePath,
        key,
        hasChildren: hasChildren(node),
        collapsed: hasChildren(node) && isCollapsed,
      });
      if (hasChildren(node) && !isCollapsed) {
        walk(Object.values(node.children), indent + (last ? '    ' : '│   '),
          nodePath);
      }
    });
  };
  walk(Object.values(tree), '', []);
  return lines;
};

/** Path keys of all nodes that have children, to start fully collapsed. */
export const allParentKeys = (tree, path = []) =>
  Object.values(tree).flatMap(node => {
    if (!hasChildren(node)) return [];
    const nodePath = path.concat(node.name);
    return [nodePath.join('/'), ...allParentKeys(node.children, nodePath)];
  });
