import type { Content, LocalNode, MathNode, NoteCandidate, ViewDocument } from './types';
export type { LocalNode } from './types';

/*
 * 用户自己的笔记作为节点（下称「本地笔记节点」）。
 *
 * ## 为什么放在视图里
 *
 * 公共内容快照 M 是不可变、带内容哈希的教材本体；学习者自己的笔记属于 E 层。
 * 把它写进 M 会破坏 M/E 边界与内容哈希，所以本地笔记节点随视图保存：
 * 换机器、导出便携包时与视图一起走，但不回写公共本体。
 *
 * ## 与公共节点的关系
 *
 * 本地节点的 ID 以 `note:` 开头，避免与公共节点撞号；它们可以参与关系、位置、锁定，
 * 也可以被关系编辑器选为输入/输出。版本取笔记正文的哈希（宿主计算）：
 * 笔记改过内容后重新同步，版本变化会让引用它的关系如实变成「证据已过期」。
 * 笔记只在库内存在，所以 `notePath` 是库内相对路径；视图被导入到没有这条笔记的库时，
 * 节点仍能显示，只是打不开原文。
 */

export const LOCAL_NOTE_KIND = 'Note';
export const NOTE_ID_PREFIX = 'note:';
export const LOCAL_NOTE_CHAPTER = '我的笔记';
export const NOTE_VERSION_PATTERN = /^note:[a-f0-9]{8,64}$/;
export const NOTE_ID_PATTERN = /^note:[a-z0-9-]{8,64}$/;

/** 新本地节点的 ID；调用方传入随机 UUID（渲染进程与宿主都提供 crypto）。 */
export function localNoteId(uuid: string) { return `${NOTE_ID_PREFIX}${uuid}`; }

export function isLocalNoteId(id: string) { return id.startsWith(NOTE_ID_PREFIX); }

/**
 * 从 Markdown 正文抽摘要：跳过 frontmatter、标题、列表符号与空行，取第一段普通文字。
 *
 * 摘要只是面板里的一行提示，不声称概括了笔记内容；完整正文始终在笔记里。
 */
export function noteSummary(text: string, limit = 160) {
  const lines = text.replaceAll('\r\n', '\n').split('\n');
  let index = 0;
  if (lines[0]?.trim() === '---') {
    const end = lines.findIndex((line, i) => i > 0 && line.trim() === '---');
    if (end > 0) index = end + 1;
  }
  for (; index < lines.length; index += 1) {
    const raw = lines[index].trim();
    if (!raw || raw.startsWith('```') || raw.startsWith('|')) continue;
    /* 标题只是结构，不是可作摘要的一句话；分隔线与表格同样跳过。 */
    if (/^#{1,6}\s/.test(raw)) continue;
    if (/^([-*_])\1{2,}$/.test(raw)) continue;
    const line = raw
      .replace(/^>\s?/, '')
      .replace(/^[-*+]\s+/, '')
      .replace(/^\d+\.\s+/, '');
    if (!line) continue;
    const clean = line.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`~]/g, '').trim();
    if (!clean) continue;
    const chars = [...clean];
    return chars.length > limit ? `${chars.slice(0, limit).join('')}…` : clean;
  }
  return '（这条笔记还没有可作摘要的正文）';
}

/** 本地节点在画布/阅读面板里的公共节点形态；`body` 只放摘要，不复制正文。 */
export function localMathNode(node: LocalNode): MathNode {
  return {
    id: node.id, version: node.version, title: node.title, kind: LOCAL_NOTE_KIND,
    chapter: LOCAL_NOTE_CHAPTER, summary: node.summary, body: node.summary,
    source: node.notePath, sourceReviewed: false, evidenceStatus: 'NOT-CLAIMED',
  };
}

export function localNodesOf(view: ViewDocument): LocalNode[] { return view.localNodes ?? []; }

/** 公共节点 + 本地笔记节点，按「公共在前」的稳定顺序。画布与布局都读这一份。 */
export function viewNodes(content: Content, view: ViewDocument): MathNode[] {
  const locals = localNodesOf(view).map(localMathNode);
  return locals.length ? [...content.nodes, ...locals] : content.nodes;
}

export function viewNodeMap(content: Content, view: ViewDocument) {
  return new Map(viewNodes(content, view).map(node => [node.id, node]));
}

/**
 * 供布局与增量摆位使用的合并内容：只替换 `nodes`，动作仍来自公共内容。
 * 不要把它交给推荐器或规划器——本地笔记不是教材对象，不该混进「推荐加入」。
 */
export function viewContent(content: Content, view: ViewDocument): Content {
  const locals = localNodesOf(view).map(localMathNode);
  return locals.length ? { ...content, nodes: [...content.nodes, ...locals] } : content;
}

export function findLocalNode(view: ViewDocument, id: string) {
  return localNodesOf(view).find(node => node.id === id) ?? null;
}

/** 追加或替换一条本地节点（按 ID 去重），不改变 `added`。 */
export function withLocalNode(view: ViewDocument, node: LocalNode): ViewDocument {
  const rest = localNodesOf(view).filter(existing => existing.id !== node.id);
  return { ...view, localNodes: [...rest, node] };
}

/** 同步一条本地节点的元数据（标题/版本/摘要）；未找到时保持原视图。 */
export function syncLocalNode(view: ViewDocument, node: LocalNode): ViewDocument {
  if (!localNodesOf(view).some(existing => existing.id === node.id)) return view;
  return withLocalNode(view, node);
}

/**
 * 删除一条本地节点，并清掉它在视图里的全部痕迹：
 * 位置、锁定、布局锚点、引用它的关系、它的定义来源登记与笔记绑定。
 * 笔记原文不动——删除的只是「作为节点」这一层。
 */
export function withoutLocalNode(view: ViewDocument, id: string): ViewDocument {
  if (!localNodesOf(view).some(node => node.id === id)) return view;
  const { [id]: _position, ...positions } = view.positions;
  const { [id]: _binding, ...bindings } = view.bindings;
  const { [id]: _source, ...formalSources } = view.formalSources ?? {};
  return {
    ...view,
    localNodes: localNodesOf(view).filter(node => node.id !== id),
    added: view.added.filter(added => added !== id),
    positions,
    locked: view.locked.filter(locked => locked !== id),
    layout: view.layout.anchor === id ? { ...view.layout, anchor: null } : view.layout,
    relations: view.relations.filter(relation => relation.output !== id && !relation.inputs.includes(id)),
    formalSources,
    bindings,
  };
}

/** 一条笔记路径是否已被某个本地节点使用（用于「同一条笔记不重复加入」）。 */
export function localNodeForPath(view: ViewDocument, notePath: string) {
  return localNodesOf(view).find(node => node.notePath === notePath) ?? null;
}

/** 笔记改名时同步路径；返回新视图与是否有改动。 */
export function renameLocalNodePath(view: ViewDocument, oldPath: string, newPath: string) {
  let changed = false;
  const localNodes = localNodesOf(view).map(node => {
    if (node.notePath !== oldPath) return node;
    changed = true;
    return { ...node, notePath: newPath };
  });
  return changed ? { view: { ...view, localNodes }, changed } : { view, changed };
}

/**
 *「加入节点」栏里「我的笔记」那一类的一行。
 *
 * 候选来自宿主列出的库内笔记；已经作为本地节点存在的笔记保留在同一列表里，
 * 用状态区分「可加入 / 已加入但没显示 / 已在图中」，这样加入与移出都在同一处完成。
 */
export type NoteRow = {
  path: string;
  title: string;
  state: 'available' | 'local' | 'added';
  /** 已存在本地节点时的节点 ID；可加入的笔记为 null。 */
  localId: string | null;
  summary: string;
  declaredNodeId: string | null;
};

const NOTE_STATE_ORDER: Record<NoteRow['state'], number> = { available: 0, local: 1, added: 2 };

/**
 * 计算「我的笔记」候选行。
 *
 * - 笔记的 frontmatter 声明了当前内容包里的公共节点时，不列入：它已经由那个公共节点代表，
 *   再作为本地笔记会出现两个身份（与 `addNoteFromPath` 的取舍一致）。
 * - 按「可加入 → 已加入未显示 → 已在图中」排序，再用标题稳定排序；搜索同时匹配标题与路径。
 */
export function noteCandidateRows(notes: NoteCandidate[], content: Content, view: ViewDocument, query = '') {
  const publicIds = new Set(content.nodes.map(node => node.id));
  const localByPath = new Map(localNodesOf(view).map(node => [node.notePath, node]));
  const needle = query.trim().toLowerCase();
  return notes
    .filter(note => !(note.declaredNodeId && publicIds.has(note.declaredNodeId)))
    .filter(note => !needle || `${note.title} ${note.path}`.toLowerCase().includes(needle))
    .map<NoteRow>(note => {
      const local = localByPath.get(note.path);
      const state: NoteRow['state'] = !local ? 'available' : view.added.includes(local.id) ? 'added' : 'local';
      return { path: note.path, title: note.title, state, localId: local?.id ?? null, summary: local?.summary ?? '', declaredNodeId: note.declaredNodeId };
    })
    .sort((a, b) => NOTE_STATE_ORDER[a.state] - NOTE_STATE_ORDER[b.state] || a.title.localeCompare(b.title, 'zh-CN') || a.path.localeCompare(b.path));
}

/** 本地节点存在、但笔记已不在候选列表里（被删除或移出库）：仍然显示，只是打不开原文。 */
export function orphanLocalNodes(view: ViewDocument, notes: NoteCandidate[]) {
  const listed = new Set(notes.map(note => note.path));
  return localNodesOf(view).filter(node => !listed.has(node.notePath));
}
