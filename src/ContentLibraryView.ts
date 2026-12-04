import {ItemView,MarkdownRenderer,Notice,WorkspaceLeaf,Plugin} from 'obsidian';
import {compileContentLibrary} from '../upstream/mcs-web/shared/content-documents.mjs';
import type {ContentSource,ContentLibrary} from '../upstream/mcs-web/shared/content-documents.mjs';
import bundled from './generated/object-documents.json';

export const CONTENT_VIEW='mcs-formal-content';
export class ContentLibraryView extends ItemView {
  library:ContentLibrary|null=null;
  constructor(leaf:WorkspaceLeaf,readonly plugin:Plugin){super(leaf);}
  getViewType(){return CONTENT_VIEW;}
  getDisplayText(){return '形式对象与阅读节点';}
  getIcon(){return 'book-open';}
  async onOpen(){await this.loadLibrary(bundled);}
  async loadLibrary(sources:ContentSource[],id?:string){
    try{this.library=compileContentLibrary(sources);await this.show(id);}
    catch(error){
      this.library=null;this.contentEl.empty();this.contentEl.createEl('p',{text:`文档未通过校验：${(error as Error).message}`,attr:{role:'alert'}});
      const retry=this.contentEl.createEl('button',{text:'重新读取当前库'});retry.onclick=()=>void this.vaultSources().then(s=>this.loadLibrary(s)).catch(e=>new Notice(e.message));
      const builtin=this.contentEl.createEl('button',{text:'读取内置试点'});builtin.onclick=()=>void this.loadLibrary(bundled);
    }
  }
  async vaultSources():Promise<ContentSource[]>{
    const files=this.app.vault.getMarkdownFiles().filter(f=>/^mcs-content\/(objects|nodes|relations)\/.+\.md$/i.test(f.path));
    if(!files.length)throw new Error('请将 mcs-content/objects 与 mcs-content/nodes 一起放入当前库；原笔记不会被改写。');
    return Promise.all(files.map(async f=>({path:f.path.slice('mcs-content/'.length),markdown:await this.app.vault.read(f)})));
  }
  async show(id?:string){
    const l=this.library;if(!l)return;
    const el=this.contentEl;el.empty();el.addClass('mcs-content-library');
    const bar=el.createDiv();
    const button=(title:string,action:()=>void)=>{const b=bar.createEl('button',{text:title});b.onclick=action;};
    button('文档目录',()=>void this.show());
    button('读取当前库的 mcs-content',()=>void this.vaultSources().then(s=>this.loadLibrary(s)).catch(e=>new Notice(e.message)));
    button('读取内置试点',()=>void this.loadLibrary(bundled));
    const jump=(parent:HTMLElement,target:string,title:string)=>{const b=parent.createEl('button',{text:title});b.onclick=()=>void this.show(target);};
    const object=l.objects.find(o=>o.id===id),node=l.nodes.find(n=>n.id===id);
    if(!id){
      el.createEl('h1',{text:'形式对象与阅读节点'});
      el.createEl('p',{text:'离线检查类型、构造、版本与引用。数学对象属于 M，公共讲解属于 L；当前库的副本不会自动发布或改变掌握状态。'});
      for(const level of l.scale.levels){el.createEl('h2',{text:level.title});const list=el.createEl('ul');for(const o of l.objects.filter(o=>o.scale===level.id))jump(list.createEl('li'),o.id,o.title);}
      el.createEl('h2',{text:'阅读节点'});const list=el.createEl('ul');for(const n of l.nodes)jump(list.createEl('li'),n.id,n.title);
      return;
    }
    if(!object&&!node){el.createEl('p',{text:'该文档不在当前内容集中。'});return;}
    const document=object??node!;el.createEl('h1',{text:document.title});
    el.createEl('p',{text:`${document.id} · 版本 ${document.version}`});
    if(object){
      el.createEl('p',{text:`${l.scale.levels.find(s=>s.id===object.scale)?.title} · 结构校验通过；未执行 Lean 重放。`});
      const detail=el.createEl('details');detail.createEl('summary',{text:'背景、假设、摘要与模块接口'});
      detail.createEl('pre').createEl('code',{text:JSON.stringify({context:object.normalizedContext,assumptions:object.assumptions,formalHash:object.formalHash,imports:object.imports,exports:object.exports,links:object.links},null,2)});
      for(const d of object.declarations){el.createEl('h2',{text:`${d.id} : ${d.type}`});el.createEl('pre').createEl('code',{text:d.source});}
      if(object.normalizedContext.bound?.length)el.createEl('p',{text:`继承绑定类型（最近者在前）：${object.normalizedContext.bound.join(', ')}。表达保留语境，不视为闭合声明。`});
      if(object.construction){el.createEl('h2',{text:`构造：${object.construction.kind}`});const inputs=el.createEl('ul');for(const input of object.construction.inputs)jump(inputs.createEl('li'),input.ref.id,`${input.position}: ${l.objects.find(o=>o.id===input.ref.id)?.title??input.ref.id}`);}
      for(const binding of object.lean){el.createEl('h2',{text:'Lean 对应'});el.createEl('code',{text:binding.target});el.createEl('p',{text:binding.mapping});el.createEl('p',{text:'对应审阅：pending。机器核验请在网站的该对象页运行；本地导入的报告不能自行声明通过。'});}
      el.createEl('h2',{text:'形式成员与引用'});const list=el.createEl('ul');for(const r of [...object.members,...object.references])jump(list.createEl('li'),r.id,l.objects.find(o=>o.id===r.id)?.title??r.id);
      el.createEl('h2',{text:'相关讲解'});const readings=el.createEl('ul');for(const n of l.nodes.filter(n=>n.objects.some(r=>r.id===object.id)))jump(readings.createEl('li'),n.id,n.title);
    }else if(node){
      el.createEl('h2',{text:'本篇目标'});const goals=el.createEl('ul');for(const goal of node.goals)goals.createEl('li',{text:goal});
      el.createEl('h2',{text:'本篇引用'});const list=el.createEl('ul');for(const r of node.objects)jump(list.createEl('li'),r.id,l.objects.find(o=>o.id===r.id)?.title??r.id);
    }
    const body=el.createDiv();await MarkdownRenderer.render(this.app,document.body,body,`mcs-content/${document.path}`,this);
  }
}

export function registerContentLibrary(plugin:Plugin){
  plugin.registerView(CONTENT_VIEW,leaf=>new ContentLibraryView(leaf,plugin));
  const open=async()=>{const leaf=plugin.app.workspace.getLeavesOfType(CONTENT_VIEW)[0]??plugin.app.workspace.getLeaf('tab');await leaf.setViewState({type:CONTENT_VIEW,active:true});await plugin.app.workspace.revealLeaf(leaf);return leaf.view as ContentLibraryView;};
  plugin.addCommand({id:'open-formal-content',name:'打开形式对象与阅读节点',callback:()=>void open()});
  for(const tag of ['mcs-object','mcs-node'])plugin.registerMarkdownCodeBlockProcessor(tag,async(source,el,context)=>{
    try{
      const data=JSON.parse(source);el.createEl('strong',{text:tag==='mcs-object'?'数学对象接口':'阅读节点接口'});el.createEl('p',{text:`${data.id??'未登记身份'} · ${data.version??'未登记版本'}`});
      el.createEl('p',{text:'接口已读取；在文档库中核对类型、依赖与摘要。'});
      const b=el.createEl('button',{text:'核对并打开'});b.onclick=()=>void open().then(async view=>{
        if(/^mcs-content\/(objects|nodes)\//i.test(context.sourcePath))await view.loadLibrary(await view.vaultSources(),data.id);
        else {new Notice('当前文件不在 mcs-content/objects 或 nodes 中，不能按内置同名对象冒充已核对。');}
      }).catch(e=>new Notice(e.message));
    }catch(error){el.createEl('p',{text:`接口损坏：${(error as Error).message}`,attr:{role:'alert'}});}
  });
}
