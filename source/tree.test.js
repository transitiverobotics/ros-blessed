import assert from 'assert';
import { topicsToTree, flattenTree, allParentKeys } from './tree.js';

describe('topic tree', () => {
  const tree = topicsToTree(['/rosout', '/a/b', '/a/c/d']);

  it('splits topic names on /', () => {
    assert.ok(tree.rosout.topic);
    assert.ok(tree.a.children.b.topic);
    assert.ok(!tree.a.topic);
    assert.ok(tree.a.children.c.children.d.topic);
  });

  it('handles topic names that are Object.prototype keys', () => {
    const t = topicsToTree(['/constructor/toString']);
    assert.deepEqual(flattenTree(t).map(l => l.key),
      ['constructor', 'constructor/toString']);
  });

  it('flattens with tree prefixes', () => {
    const lines = flattenTree(tree).map(l => l.prefix + l.node.name);
    assert.deepEqual(lines, [
      '├── a',
      '│   ├── b',
      '│   └── c',
      '│       └── d',
      '└── rosout',
    ]);
  });

  it('hides collapsed sub-trees', () => {
    const lines = flattenTree(tree, new Set(allParentKeys(tree)));
    assert.deepEqual(lines.map(l => l.key), ['a', 'rosout']);
    assert.ok(lines[0].collapsed);
    assert.ok(!lines[1].collapsed);
  });
});
