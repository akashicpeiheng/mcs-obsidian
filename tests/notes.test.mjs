import test from 'node:test';
import assert from 'node:assert/strict';
import {
  localNoteId, isLocalNoteId, noteSummary, localMathNode, viewNodes, viewContent,
  withLocalNode, syncLocalNode, withoutLocalNode, findLocalNode, localNodeForPath,
  renameLocalNodePath, noteCandidateRows, orphanLocalNodes,
} from '../src/notes.ts';
import {
  createView, validateView, validateRelation, relationState, contentHash,
  exportBundle, importBundle,
} from '../src/core.mjs';

const content = {
  schema: 'mcs-content/1', version: 'pending', title: 'local note fixture',
  nodes: ['a', 'b'].map(id => ({ id, version: '1', title: `节点${id}`, kind: 'Concept', chapter: '测试', summary: id, body: id, source: 'test', sourceReviewed: false, evidenceStatus: 'DEF' })),
  actions: [], boundary: [], templates: [],
};
content.version = contentHash(content);

const local = (patch = {}) => ({
  id: localNoteId('11111111-2222-3333-4444-555555555555'),
  title: '我的局部笔记', notePath: '我的笔记/局部.md', version: 'note:0123456789abcdef',
  summary: '一句摘要', addedAt: '2026-10-17T00:00:00.000Z', ...patch,
});

test('note summary skips frontmatter and headings, strips inline markup, and truncates with an ellipsis', () => {
  const text = '---\ntitle: x\nmcs-node-id: jiang:matrix-rank\n---\n\n# 标题\n\n> 引用行\n\n这是**第一段**普通文字，带一个 [链接](https://example.com) 与 `代码`。\n\n第二段不该被取到。';
  assert.equal(noteSummary(text), '引用行');
  assert.equal(noteSummary('# 只有标题\n\n正文第一行'), '正文第一行');
  assert.equal(noteSummary('# 只有标题'), '（这条笔记还没有可作摘要的正文）');
  const long = noteSummary('很长'.repeat(200), 10);
  assert.equal([...long].length, 11);
  assert.ok(long.endsWith('…'));
});

test('a local note becomes a public-shaped node whose body is only the summary', () => {
  const node = localMathNode(local());
  assert.equal(node.kind, 'Note');
  assert.equal(node.evidenceStatus, 'NOT-CLAIMED');
  assert.equal(node.source, '我的笔记/局部.md');
  assert.equal(node.body, '一句摘要');
  assert.ok(isLocalNoteId(node.id));
});

test('view nodes merge public content first and local notes after, leaving recommendations untouched', () => {
  const view = withLocalNode(createView(content), local());
  const nodes = viewNodes(content, view);
  assert.deepEqual(nodes.map(n => n.id), ['a', 'b', local().id]);
  assert.deepEqual(viewContent(content, view).nodes.map(n => n.id), ['a', 'b', local().id]);
  assert.equal(content.nodes.length, 2, '公共内容不被修改');
  assert.equal(viewContent(content, createView(content)).nodes.length, 2);
});

test('local notes upsert, sync and removal clean every trace without touching the note', () => {
  let view = createView(content);
  const note = local();
  view = withLocalNode(view, note);
  assert.equal(view.localNodes.length, 1);
  view = withLocalNode(view, { ...note, title: '改过的标题' });
  assert.equal(view.localNodes.length, 1, '同一 ID 只留一条');
  assert.equal(findLocalNode(view, note.id).title, '改过的标题');
  assert.equal(localNodeForPath(view, note.notePath).id, note.id);

  view = {
    ...view, added: [note.id], positions: { [note.id]: { x: 10, y: 20 } }, locked: [note.id],
    layout: { mode: 'logic', anchor: note.id }, bindings: { [note.id]: note.notePath },
    formalSources: { [note.id]: { version: note.version, declarations: {}, definitions: [] } },
    relations: [{
      id: 'r', kind: 'topic', inputs: ['a'], output: note.id, explanation: '引用本地笔记', nodeVersions: { a: '1', [note.id]: note.version }, sourceReviewed: false,
    }],
  };
  validateView(view, content);
  const removed = withoutLocalNode(view, note.id);
  assert.deepEqual(removed.localNodes, []);
  assert.deepEqual(removed.added, []);
  assert.deepEqual(removed.positions, {});
  assert.deepEqual(removed.locked, []);
  assert.equal(removed.layout.anchor, null);
  assert.deepEqual(removed.relations, []);
  assert.deepEqual(removed.formalSources, {});
  assert.deepEqual(removed.bindings, {});
  validateView(removed, content);
  assert.deepEqual(withoutLocalNode(removed, note.id), removed, '重复删除是幂等的');
});

test('a relation to a local note is protocol-valid and becomes stale when the note version changes', () => {
  const view = { ...withLocalNode(createView(content), local()), added: [local().id] };
  const relation = {
    id: 'r', kind: 'topic', inputs: ['a'], output: local().id, explanation: '我的笔记与这个概念的关联',
    nodeVersions: { a: '1', [local().id]: local().version }, sourceReviewed: false,
  };
  validateRelation(relation, content, view.localNodes);
  assert.equal(relationState(relation, content, new Map(), { localNodes: view.localNodes }), 'unchecked');
  const changed = [{ ...local(), version: 'note:fedcba9876543210' }];
  assert.equal(relationState(relation, content, new Map(), { localNodes: changed }), 'stale', '笔记改过内容后关系证据过期');
  assert.throws(() => validateRelation({ ...relation, output: 'note:missing-0000' }, content, view.localNodes), /输入输出/);
});

test('local node protocol rejects collisions, bad ids and paths, and duplicate notes', () => {
  const cases = [
    [{ ...local(), id: 'local:1' }, /note:/],
    [{ ...local(), title: ' 前后有空白 ' }, /标题/],
    [{ ...local(), title: '两\n行' }, /标题/],
    [{ ...local(), notePath: '../外面.md' }, /库内/],
    [{ ...local(), notePath: 'C:/外面.md' }, /库内/],
    [{ ...local(), notePath: '笔记.txt' }, /\.md/],
    [{ ...local(), version: '1' }, /版本/],
    [{ ...local(), addedAt: undefined }, /加入时间/],
    [{ ...local(), summary: '长'.repeat(401) }, /摘要/],
    [{ ...local(), extra: true }, /未定义字段/],
  ];
  for (const [node, pattern] of cases) assert.throws(() => validateView(withLocalNode(createView(content), node), content), pattern);
  /* 同一条笔记两条节点：路径重复；同一 ID 两条：ID 重复。 */
  assert.throws(() => validateView({ ...createView(content), localNodes: [local({ id: 'note:aaaa-bbbb-cccc' }), local({ id: 'note:dddd-eeee-ffff' })] }, content), /同一条笔记/);
  assert.throws(() => validateView({ ...createView(content), localNodes: [local({ id: 'note:aaaa-bbbb-cccc' }), local({ id: 'note:aaaa-bbbb-cccc' })] }, content), /ID 重复/);
  const contentClash = createView(content);
  assert.throws(() => validateView({ ...contentClash, localNodes: [{ ...local(), id: 'a' }] }, content), /note:/);
});

test('old views without localNodes read as an empty list, and bundles keep local notes across round trips', () => {
  const view = createView(content);
  view.added = ['a'];
  view.positions = { a: { x: 1, y: 2 } };
  const legacy = structuredClone(view);
  delete legacy.localNodes;
  assert.deepEqual(validateView(legacy, content).localNodes, []);
  assert.deepEqual(validateView(view, content).localNodes, []);

  const withNote = { ...withLocalNode(view, local()), added: [local().id], positions: { [local().id]: { x: 5, y: 6 } } };
  const roundTrip = importBundle(exportBundle(content, withNote)).view;
  assert.deepEqual(roundTrip.localNodes, withNote.localNodes);
  assert.equal(roundTrip.added[0], local().id);
});

test('renaming a note updates every local node that points at it', () => {
  const view = withLocalNode(createView(content), local());
  const renamed = renameLocalNodePath(view, '我的笔记/局部.md', '我的笔记/改名.md');
  assert.equal(renamed.changed, true);
  assert.equal(renamed.view.localNodes[0].notePath, '我的笔记/改名.md');
  assert.equal(renameLocalNodePath(renamed.view, '别的.md', 'x.md').changed, false);
});

test('sidebar note candidates put own notes first, hide notes already represented by public nodes, and keep add/remove state', () => {
  const notes = [
    { path: '乙.md', title: '乙', declaredNodeId: null },
    { path: '甲.md', title: '甲', declaredNodeId: null },
    { path: '公共.md', title: '公共', declaredNodeId: 'a' },
    { path: '我的笔记/局部.md', title: '局部', declaredNodeId: null },
  ];
  const base = createView(content);
  const rows = noteCandidateRows(notes, content, base, '');
  /* 声明了当前公共节点的笔记不出现在「我的笔记」里；其余按「可加入」在前、再按中文标题排序。 */
  assert.deepEqual(rows.map(row => row.path), ['甲.md', '我的笔记/局部.md', '乙.md']);
  assert.ok(rows.every(row => row.state === 'available'));
  assert.ok(!rows.some(row => row.path === '公共.md'));
  const localId = local().id;
  const withNote = { ...withLocalNode(base, local()), added: [localId] };
  const added = noteCandidateRows(notes, content, withNote, '').find(row => row.path === '我的笔记/局部.md');
  assert.equal(added.state, 'added');
  assert.equal(added.localId, localId);
  assert.equal(added.summary, '一句摘要');
  const hidden = noteCandidateRows(notes, content, withLocalNode(base, local()), '').find(row => row.path === '我的笔记/局部.md');
  assert.equal(hidden.state, 'local', '已加入但没显示时仍可再加入');
  /* 搜索同时匹配标题与路径；不匹配的公共节点文档不会出现。 */
  assert.deepEqual(noteCandidateRows(notes, content, base, '局部').map(row => row.path), ['我的笔记/局部.md']);
  assert.deepEqual(noteCandidateRows(notes, content, base, '不存在的词'), []);
  /* 笔记被删除/移出库后，本地节点仍列在「笔记不在库内」的补充行里。 */
  assert.deepEqual(orphanLocalNodes(withNote, notes), []);
  const orphans = orphanLocalNodes(withNote, notes.filter(note => note.path !== '我的笔记/局部.md'));
  assert.deepEqual(orphans.map(node => node.id), [localId]);
});
