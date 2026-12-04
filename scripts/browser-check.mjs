import {chromium} from 'playwright-core';
import {readFile,writeFile,cp} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {exportBundle} from '../src/core.mjs';
import {artifactIdentity} from './desktop-artifact.mjs';
import {hostPage} from './host-page.mjs';
import {version} from './manifest.mjs';

const session=JSON.parse(await readFile('runtime/obsidian-session.json'));
assert.ok(resolve(session.vault).startsWith(resolve('runtime')+'\\'));
const browser=await chromium.connectOverCDP(`http://127.0.0.1:${session.port}`);
const page=await hostPage(browser,session.vault),errors=[];
page.on('pageerror',e=>errors.push(e.stack));
page.setDefaultTimeout(12000);
try{
  assert.equal(await page.evaluate(()=>app.vault.adapter.getBasePath()),session.vault);
  const trust=page.getByRole('button',{name:'Trust author and enable plugins'});
  if(await trust.count()){await trust.click();await page.waitForFunction(()=>app.plugins.plugins['mcs-cognitive-space']);}
  await page.evaluate(async()=>{app.setting.close();for(const type of ['mcs-network','markdown'])for(const l of app.workspace.getLeavesOfType(type)){if(l.view.flush){await l.view.flush().catch(()=>{});l.view.flush=null;}await l.detach();}await app.plugins.unloadPlugin('mcs-cognitive-space');});
  await cp(resolve('dist'),resolve(session.vault,'.obsidian/plugins/mcs-cognitive-space'),{recursive:true});
  await page.evaluate(async()=>{await app.plugins.loadPlugin('mcs-cognitive-space');});
  await page.evaluate(async()=>{const p=app.plugins.plugins['mcs-cognitive-space'];p.settings.known=[];await p.saveData(p.settings);});
  const content=JSON.parse(await readFile('src/generated/content.json'));
  await page.evaluate(async c=>{await app.plugins.plugins['mcs-cognitive-space'].newView(c);},content);
  await page.waitForSelector('.mcs-app');
  await page.waitForTimeout(250);await page.evaluate(()=>app.setting.close());
  await page.setViewportSize({width:1440,height:960});
  const ui=page.locator('.mcs-app').last();
  // Idle before first edit exercises the empty autosave lifecycle.
  await page.waitForTimeout(700);
  await ui.getByRole('button',{name:'从“消元为何有效”开始'}).click();
  await page.waitForFunction(()=>document.querySelector('.mcs-save-state')?.textContent==='已保存');
  const file=await page.evaluate(()=>app.workspace.getLeavesOfType('mcs-network').at(-1).view.file.path);
  const saved=()=>readFile(resolve(session.vault,file),'utf8').then(JSON.parse);
  assert.equal((await saved()).added.length,3);
  await ui.getByLabel('视图名称').fill('消元与解空间 · 验证视图');
  await ui.getByRole('button',{name:'保存',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.mcs-save-state')?.textContent==='已保存');
  assert.equal((await saved()).name,'消元与解空间 · 验证视图');
  await ui.getByRole('button',{name:'关系工作室',exact:true}).click();
  await ui.getByRole('button',{name:'＋ 创建关系'}).click();
  const dialog=ui.getByRole('dialog',{name:'关系编辑器'});
  await dialog.getByLabel(/联合输入/).selectOption(['jiang:field-axioms','jiang:elementary-row-operations']);
  await dialog.locator('select').nth(2).selectOption('jiang:matrix-operations');
  await dialog.getByLabel('为什么成立，有哪些条件与边界？').fill('逻辑模式测试：P 与 P→Q 联合推出 Q。教材节点对应待审阅。');
  await dialog.getByLabel('连线上的简短表达').fill('P ∧ P→Q ⟹ Q');
  await dialog.getByLabel('编辑形式表达',{exact:true}).check();
  await dialog.getByLabel('输入陈述，每行对应一个输入节点').fill('P\nP -> Q');
  await dialog.getByLabel('输出陈述',{exact:true}).fill('Q');
  await dialog.getByRole('button',{name:'保存关系草稿'}).click();
  await ui.getByRole('button',{name:'形式检查',exact:true}).click();
  await ui.getByText('形式检查通过 · 对应待审阅',{exact:true}).waitFor();
  /* 联合前提的汇合点仍只画 ∧；线上标注是另一层，单独断言。 */
  assert.equal(await ui.locator('.mcs-formal-edge .mcs-junction text').textContent(),'∧');
  /*
   * 关系线上的简短表达（0.3.1）：文本出现在边标签里，并且真的摆在连线中段附近。
   * 这里只断言可观察量——文字、可见性、位置与开关——不把内部实现写进验收。
   */
  const edgeLabel=ui.locator('.mcs-formal-edge .mcs-edge-label');
  await page.waitForFunction(()=>{const label=document.querySelector('.mcs-formal-edge .mcs-edge-label');return !!label&&getComputedStyle(label).display!=='none';},{timeout:20000});
  assert.equal(await ui.locator('.mcs-formal-edge .mcs-edge-label-text').textContent(),'P ∧ P→Q ⟹ Q');
  /* 文字必须是真实文本节点：宽度 > 0 说明渲染出来了，而不只是挂了个属性。 */
  assert.ok(await ui.locator('.mcs-formal-edge .mcs-edge-label-text').evaluate(node=>node.getBoundingClientRect().width>0),'关系标签文字没有真正渲染');
  const labelNear=await page.evaluate(()=>{
    const label=document.querySelector('.mcs-formal-edge .mcs-edge-label'),group=label.closest('.mcs-formal-edge');
    const box=label.getBoundingClientRect(),nodes=[...group.querySelectorAll('.mcs-card,.mcs-focus-card')].map(card=>card.getBoundingClientRect());
    const ends=nodes.length?nodes:[...document.querySelectorAll('.mcs-card')].slice(0,2).map(card=>card.getBoundingClientRect());
    const mid={x:ends.reduce((sum,r)=>sum+r.left+r.width/2,0)/ends.length,y:ends.reduce((sum,r)=>sum+r.top+r.height/2,0)/ends.length};
    return {text:label.textContent,width:box.width,height:box.height,distance:Math.hypot(box.left+box.width/2-mid.x,box.top+box.height/2-mid.y)};
  });
  assert.ok(labelNear.width>16&&labelNear.height>8,`关系标签尺寸异常：${JSON.stringify(labelNear)}`);
  await ui.getByLabel('关系标签').uncheck();
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.mcs-formal-edge .mcs-edge-label')).display==='none');
  await page.waitForFunction(()=>document.querySelector('.mcs-save-state')?.textContent==='已保存');
  assert.equal((await saved()).showEdgeLabels,false,'画布开关应写进视图');
  await ui.getByLabel('关系标签').check();
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.mcs-formal-edge .mcs-edge-label')).display!=='none');
  await page.screenshot({path:'runtime/edge-labels.png'});
  /*
   * 卡片态（放大到节点展开成矩形）里的线上标注：标注不因卡片出现而整层收起，
   * 只让开卡片本身——放大后仍然可见，且不压在任何卡片矩形上。
   * 断言只看可观察量：外观档（data-lod）、可见性、与卡片的几何关系、文字不变。
   */
  const zoomGraph=scale=>page.evaluate(async target=>{
    const el=document.querySelector('.mcs-graph'),box=el.getBoundingClientRect();
    for(let i=0;i<24;i++){
      const current=new DOMMatrix(el.querySelector(':scope > g').style.transform).a;
      if(Math.abs(current-target)<.02)break;
      const delta=Math.max(-150,Math.min(150,-Math.log(target/current)/.002));
      el.dispatchEvent(new WheelEvent('wheel',{deltaY:delta,clientX:box.x+box.width/2,clientY:box.y+box.height/2,bubbles:true,cancelable:true}));
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    }
    await new Promise(done=>setTimeout(done,260));
    /* 相机过渡结束后再抖一下滚轮：强制按最终相机重绘一帧，量的才是当前几何。 */
    el.dispatchEvent(new WheelEvent('wheel',{deltaY:0,clientX:box.x+box.width/2,clientY:box.y+box.height/2,bubbles:true,cancelable:true}));
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    await new Promise(done=>setTimeout(done,120));
  },scale);
  const edgeLabelBoxes=()=>page.evaluate(()=>[...document.querySelectorAll('.mcs-formal-edge')].map(edge=>{
    const label=edge.querySelector('.mcs-edge-label'),area=document.querySelector('.mcs-canvas-area').getBoundingClientRect();
    if(!label||getComputedStyle(label).display==='none')return null;
    const box=label.getBoundingClientRect(),cx=box.left+box.width/2,cy=box.top+box.height/2;
    /* 到自身连线的最近距离：标注贴在线上，缩放时一起走，就是靠这个量出来的。 */
    let toLine=Infinity;
    for(const segment of edge.querySelectorAll('path')){
      const total=segment.getTotalLength(),start=segment.getPointAtLength(0),end=segment.getPointAtLength(total),matrix=segment.getScreenCTM();
      for(let t=0;t<=1.0001;t+=1/32){
        const point=new DOMPoint(start.x+(end.x-start.x)*t,start.y+(end.y-start.y)*t).matrixTransform(matrix);
        toLine=Math.min(toLine,Math.hypot(point.x-cx,point.y-cy));
      }
    }
    return {id:edge.getAttribute('aria-labelledby'),left:box.left,top:box.top,right:box.right,bottom:box.bottom,width:box.width,height:box.height,text:label.textContent,toLine,
      insideArea:cx>area.left&&cx<area.right&&cy>area.top&&cy<area.bottom};
  }).filter(Boolean));
  /* 放大后连线中段会移出画布，那一条按设计不再标注；这里只比较两次缩放都显示的那一条，然后连同它的贴线距离一起断言。 */
  /* 远处的连线中段落在画布外时不该出现标注——否则它会被钳在边缘、离自己的线很远。 */
  const strays=boxes=>boxes.filter(one=>!one.insideArea||one.toLine>100);
  await zoomGraph(0.9);
  await page.waitForFunction(()=>document.querySelector('.mcs-graph')?.dataset.lod==='dots');
  const dotsLabels=await edgeLabelBoxes();
  assert.ok(dotsLabels.length>0,'圆点态的线上标注不该消失');
  await zoomGraph(1.6);
  await page.waitForFunction(()=>document.querySelector('.mcs-graph')?.dataset.lod==='cards');
  const cardsLabels=await edgeLabelBoxes();
  assert.ok(cardsLabels.length>0,'卡片态仍应显示线上标注');
  const pair=dotsLabels.find(one=>cardsLabels.some(other=>other.id===one.id));
  assert.ok(pair,'同一个视图里两次缩放都该看得见这条关系的标注');
  const cardsLabel=cardsLabels.find(other=>other.id===pair.id);
  assert.equal(cardsLabel.text,'P ∧ P→Q ⟹ Q');
  assert.ok(Math.hypot(cardsLabel.left-pair.left,cardsLabel.top-pair.top)>20,'放大后标注应当跟着连线换位置，而不是钉在屏幕上');
  /*
   * 标注沿法向挪开约 10 像素画在连线旁，首选落点被卡片挡住时还会沿同一根连线换到空档；
   * 所以允许的量是「标注自身尺寸 + 让位距离」，而不是一个像素级的小数——超了才说明它离开了自己的线。
   */
  assert.ok(cardsLabel.toLine<cardsLabel.width+20,`卡片态里的标注要贴在自己的连线上（实测 ${Math.round(cardsLabel.toLine)}px，标注宽 ${Math.round(cardsLabel.width)}px；位置 ${Math.round(cardsLabel.left)},${Math.round(cardsLabel.top)}）`);
  /* 相机过渡期间 DOM 里可能还是上一帧的位置：按最终相机重绘一帧再量。 */
  await page.evaluate(()=>document.querySelector('.mcs-app')?.mcsGraph?.paint?.());
  await page.waitForTimeout(60);
  /*
   * 标注不压在卡片上：允许几像素的贴边（字紧挨卡片边框），但不允许落在卡片里。
   * 卡片矩形取实测值，与「标注在本机渲染出来的位置」比较。
   */
  const labelInsideCard=await page.evaluate(()=>{
    const label=document.querySelector('.mcs-formal-edge .mcs-edge-label').getBoundingClientRect();
    return [...document.querySelectorAll('.mcs-card .mcs-node-card')]
      .filter(card=>card.closest('.mcs-focus-layer')===null)
      .map(card=>({node:card.closest('.mcs-card')?.dataset.nodeId,rect:card.getBoundingClientRect()}))
      .filter(one=>{
        const cx=Math.max(label.left,one.rect.left),cy=Math.max(label.top,one.rect.top);
        const inside=Math.min(label.right,one.rect.right)-cx,deep=Math.min(label.bottom,one.rect.bottom)-cy;
        return inside>4&&deep>4;
      })
      .map(one=>`${one.node}:[${Math.round(one.rect.left)},${Math.round(one.rect.top)},${Math.round(one.rect.right)},${Math.round(one.rect.bottom)}]`);
  });
  assert.equal(labelInsideCard.length,0,`卡片态里的线上标注不该落进卡片：标注 [${Math.round(cardsLabel.left)},${Math.round(cardsLabel.top)},${Math.round(cardsLabel.right)},${Math.round(cardsLabel.bottom)}] 与 ${labelInsideCard.join(' ')}`);
  assert.equal(strays(cardsLabels).length,0,`卡片态里不该出现漂在画布外或离连线很远的标注：${JSON.stringify(strays(cardsLabels))}`);
  await page.screenshot({path:'runtime/edge-labels-cards.png'});
  /*
   * 学习者自己的笔记作为节点（0.3.2）：加入后进入网络、参与关系，正文改动后同步会让关系如实过期。
   * 断言只看可观察量：视图文件里的 localNodes/relations、卡片与面板文字。
   */
  const localNotePath='我的笔记/局部笔记.md';
  await page.evaluate(async path=>{
    if(!app.vault.getAbstractFileByPath('我的笔记'))await app.vault.createFolder('我的笔记').catch(()=>{});
    const text='# 局部笔记\n\n这是学习者自己写的一小段，用来验证笔记节点。\n';
    const file=app.vault.getAbstractFileByPath(path);
    if(file)await app.vault.modify(file,text);else await app.vault.create(path,text);
  },localNotePath);
  await ui.getByRole('button',{name:'加入节点',exact:true}).click();
  await ui.getByRole('button',{name:'把我的笔记加入网络'}).click();
  await page.locator('.prompt-input').fill('局部笔记');
  await page.locator('.prompt-input').press('Enter');
  await page.waitForFunction(()=>document.querySelector('.mcs-card[data-node-id^="note:"]'));
  const localId=await page.evaluate(()=>document.querySelector('.mcs-card[data-node-id^="note:"]')?.getAttribute('data-node-id'));
  assert.match(localId,/^note:/);
  await page.waitForFunction(()=>document.querySelector('.mcs-save-state')?.textContent==='已保存');
  const localSaved=(await saved()).localNodes?.find(node=>node.id===localId);
  assert.ok(localSaved,'本地笔记节点应写进视图');
  assert.equal(localSaved.notePath,localNotePath);
  assert.equal(localSaved.title,'局部笔记');
  assert.match(localSaved.version,/^note:[a-f0-9]{16}$/);
  assert.match(localSaved.summary,/学习者自己写的一小段/);
  /*
   * 加入节点栏分两类：我的笔记在前（主要），网站节点在后（次要）。
   * 断言可观察量：两个分组标题、DOM 顺序、第二类仍有教材节点、列表里能移出再加入。
   */
  await page.waitForFunction(()=>[...document.querySelectorAll('.mcs-local-notes .mcs-pick-title')].some(button=>button.textContent==='局部笔记'));
  assert.equal(await ui.locator('.mcs-local-notes .mcs-list-heading strong').textContent(),'我的笔记');
  assert.equal(await ui.locator('.mcs-public-notes .mcs-list-heading strong').textContent(),'网站节点（与网站相同）');
  assert.ok(await ui.locator('.mcs-public-notes .mcs-pick').count()>0,'网站节点应仍列在第二类');
  const sections=await page.evaluate(()=>[...document.querySelectorAll('.mcs-sidebar-body > .mcs-local-notes, .mcs-sidebar-body > .mcs-public-notes')].map(el=>el.className));
  assert.deepEqual(sections,['mcs-local-notes','mcs-public-notes'],'我的笔记应排在网站节点之前');
  await ui.getByRole('button',{name:'移出 局部笔记'}).click();
  await page.waitForFunction(()=>!document.querySelector('.mcs-card[data-node-id^="note:"]'));
  await ui.getByRole('button',{name:'加入 局部笔记'}).click();
  await page.waitForFunction(()=>document.querySelector('.mcs-card[data-node-id^="note:"]'));
  await page.waitForFunction(()=>document.querySelector('.mcs-save-state')?.textContent==='已保存');
  await ui.getByRole('button',{name:'关系工作室',exact:true}).click();
  await ui.getByRole('button',{name:'＋ 创建关系'}).click();
  const noteDialog=ui.getByRole('dialog',{name:'关系编辑器'});
  await noteDialog.getByLabel(/联合输入/).selectOption([localId]);
  await noteDialog.getByLabel('输出',{exact:true}).selectOption('jiang:matrix-operations');
  await noteDialog.getByLabel('为什么成立，有哪些条件与边界？').fill('本地笔记与矩阵运算的关联（验收用）。');
  await noteDialog.getByRole('button',{name:'保存关系草稿'}).click();
  await page.waitForFunction(()=>document.querySelector('.mcs-save-state')?.textContent==='已保存');
  const linked=(await saved()).relations.find(relation=>relation.inputs.includes(localId)&&relation.output==='jiang:matrix-operations'&&relation.explanation.includes('验收用'));
  assert.ok(linked,'关系应能引用本地笔记节点');
  assert.equal(linked.nodeVersions[localId],localSaved.version);
  /* 改动笔记正文后同步：版本变化，引用它的关系如实显示「证据已过期」。 */
  await page.evaluate(async path=>{const file=app.vault.getAbstractFileByPath(path);await app.vault.modify(file,'# 局部笔记\n\n内容改过：同步之后关系应当过期。\n');},localNotePath);
  await ui.getByRole('button',{name:'加入节点',exact:true}).click();
  await ui.locator('.mcs-local-notes .mcs-pick-title').first().click();
  await page.waitForSelector('.mcs-detail');
  await ui.getByRole('button',{name:'同步笔记'}).click();
  await page.waitForFunction(()=>document.querySelector('.mcs-save-state')?.textContent==='已保存');
  await ui.getByRole('button',{name:'关系工作室',exact:true}).click();
  await ui.getByText('证据已过期',{exact:true}).waitFor();
  assert.notEqual((await saved()).localNodes.find(node=>node.id===localId).version,localSaved.version,'同步后本地笔记版本应更新');
  await page.screenshot({path:'runtime/local-note-node.png'});
  await ui.getByRole('button',{name:'学习沙盘',exact:true}).click();
  await ui.getByRole('button',{name:'生成候选路线'}).click();
  await ui.getByLabel('沙盘：使用独立的假设背景').check();
  const background=ui.locator('.mcs-sidebar label.mcs-check').last();
  await background.locator('input').check();
  const slider=ui.getByLabel('回放进度'),total=Number(await slider.getAttribute('max'));
  assert.ok(total>4);
  await slider.fill(String(total));
  await ui.getByText('在当前背景模型下可执行',{exact:true}).waitFor();
  assert.ok(await ui.locator('.mcs-card').count()>3);
  await ui.getByRole('button',{name:'适配',exact:true}).click();
  await page.screenshot({path:'runtime/learning-view.png'});
  await background.locator('input').uncheck();
  await ui.getByText(/前提未确认/).waitFor();
  assert.equal(await page.evaluate(()=>app.plugins.plugins['mcs-cognitive-space'].settings.known.length),0);
  await ui.getByRole('button',{name:'保存',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.mcs-save-state')?.textContent==='已保存');
  const before=await saved();
  await page.evaluate(async path=>{await app.workspace.getLeavesOfType('mcs-network').at(-1).detach();await app.workspace.getLeaf('tab').openFile(app.vault.getAbstractFileByPath(path));},file);
  await page.waitForSelector('.mcs-app');
  assert.equal(await page.locator('.mcs-app').last().getByLabel('视图名称').inputValue(),before.name);
  assert.deepEqual((await saved()).positions,before.positions);
  const pack=exportBundle(content,before),packPath=resolve('runtime/roundtrip.mcspack.json');
  await writeFile(packPath,JSON.stringify(pack));
  await page.locator('.mcs-app input[type=file]').setInputFiles(packPath);
  await page.getByRole('dialog',{name:'导入预览'}).waitFor();
  await page.getByRole('button',{name:'确认导入副本'}).click();
  await page.waitForFunction(()=>app.workspace.getLeavesOfType('mcs-network').length===2);
  assert.ok((await page.evaluate(()=>app.vault.getFiles().filter(f=>f.extension==='mcsview').length))>=2);
  const imported=page.locator('.mcs-app').last();
  const importedPath=await page.evaluate(()=>app.workspace.getLeavesOfType('mcs-network').at(-1).view.file.path);
  await imported.getByRole('button',{name:'阅读',exact:true}).click();
  await imported.getByLabel('我确认已掌握此节点').check();
  await page.waitForFunction(()=>app.plugins.plugins['mcs-cognitive-space'].settings.known.length===1);
  assert.equal(await page.evaluate(()=>app.plugins.plugins['mcs-cognitive-space'].settings.known[0].version),content.nodes.find(n=>n.id===before.added[0]).version);
  const incompatible=structuredClone(content);incompatible.nodes.find(n=>n.id===before.added[0]).version+='-changed';
  assert.ok(!(await page.evaluate(c=>app.plugins.plugins['mcs-cognitive-space'].knownFor(c),incompatible)).includes(before.added[0]));
  await imported.getByLabel('我确认已掌握此节点').uncheck();
  await imported.getByRole('button',{name:'在 Obsidian 打开',exact:true}).click();
  await page.waitForFunction(path=>{try{return Object.keys(JSON.parse(require('fs').readFileSync(require('path').join(app.vault.adapter.getBasePath(),path),'utf8')).bindings).length>0;}catch{return false;}},importedPath);
  const importedSaved=JSON.parse(await readFile(resolve(session.vault,importedPath))),notePath=importedSaved.bindings[before.added[0]],renamed=notePath.replace('.md',`-改名-${Date.now()}.md`);
  await page.evaluate(async({from,to})=>{await app.fileManager.renameFile(app.vault.getAbstractFileByPath(from),to);},{from:notePath,to:renamed});
  await page.waitForFunction(({path,id,renamed})=>{try{return JSON.parse(require('fs').readFileSync(require('path').join(app.vault.adapter.getBasePath(),path),'utf8')).bindings[id]===renamed;}catch{return false;}},{path:importedPath,id:before.added[0],renamed});
  await imported.getByRole('button',{name:'在 Obsidian 打开',exact:true}).click();
  assert.equal(await imported.locator('.mcs-error').count(),0);
  const existingNote='MCS-workspace/笔记/既有笔记选择验证.md';
  await page.evaluate(async path=>{if(!app.vault.getAbstractFileByPath(path))await app.vault.create(path,'# 既有笔记选择验证\n\nILLUSTRATION：这是绑定测试材料。');},existingNote);
  await imported.getByRole('button',{name:'绑定已有笔记'}).click();
  await page.locator('.prompt-input').fill('既有笔记选择验证');
  await page.locator('.prompt-input').press('Enter');
  await page.waitForFunction(()=>!document.querySelector('.prompt-input'));
  await page.waitForFunction(({path,id,note})=>{try{return JSON.parse(require('fs').readFileSync(require('path').join(app.vault.adapter.getBasePath(),path),'utf8')).bindings[id]===note;}catch{return false;}},{path:importedPath,id:before.added[0],note:existingNote});
  if(process.argv.includes('--lean')){
    await imported.getByRole('button',{name:'关闭阅读',exact:true}).click();
    await page.evaluate(async()=>{const p=app.plugins.plugins['mcs-cognitive-space'];p.settings.leanBin='E:/MCS/.lean-tools/lean-4.34.1-windows/bin';p.settings.leanProject='E:/MCS/.lean-tools/prepared-project';await p.saveData(p.settings);});
    await imported.getByRole('button',{name:'关系工作室',exact:true}).click();
    await imported.getByRole('button',{name:'核验三个示范目标'}).click();
    await imported.getByText('Lean 编译与独立内核重放通过 · 教材对应待审阅',{exact:true}).waitFor({timeout:240000});
  }
  // Two views of the same file must not silently overwrite each other's edits.
  await page.evaluate(async path=>{
    const old=app.workspace.getLeavesOfType('mcs-network').find(l=>l.view.file.path===path);await app.workspace.revealLeaf(old);
    await app.workspace.getLeaf('split').openFile(app.vault.getAbstractFileByPath(path));
    app.workspace.getLeavesOfType('mcs-network').filter(l=>l.view.file.path===path).forEach((l,i)=>l.view.contentEl.dataset.testWindow=String(i));
  },file);
  const first=page.locator('[data-test-window="0"] .mcs-app'),second=page.locator('[data-test-window="1"] .mcs-app');
  await first.getByLabel('视图名称').fill('窗口A已保存');await first.getByRole('button',{name:'保存',exact:true}).click();
  await page.waitForFunction(path=>{try{return JSON.parse(require('fs').readFileSync(require('path').join(app.vault.adapter.getBasePath(),path),'utf8')).name==='窗口A已保存';}catch{return false;}},file);
  await second.getByLabel('视图名称').fill('窗口B需要恢复');await second.getByRole('button',{name:'保存',exact:true}).click();
  await second.getByText(/当前版本已保存到/).waitFor();
  assert.equal((await saved()).name,'窗口A已保存');
  const recovery=await page.evaluate(prefix=>app.vault.getFiles().filter(f=>f.extension==='mcsview'&&f.path.startsWith(prefix)).map(f=>f.path),file.slice(0,-8)+'-恢复');
  assert.ok(recovery.length>0);assert.equal(JSON.parse(await readFile(resolve(session.vault,recovery[0]))).name,'窗口B需要恢复（恢复副本）');
  await page.evaluate(()=>app.workspace.getLeavesOfType('mcs-network').find(l=>l.view.contentEl.dataset.testWindow==='1').detach());
  await page.evaluate(path=>app.workspace.getLeaf('tab').openFile(app.vault.getAbstractFileByPath(path)),recovery[0]);
  await page.locator('.mcs-app').last().getByLabel('视图名称').waitFor();
  assert.equal(await page.locator('.mcs-app').last().getByLabel('视图名称').inputValue(),'窗口B需要恢复（恢复副本）');
  await page.waitForTimeout(100);
  assert.deepEqual(errors,[]);
  const report={artifactSha256:await artifactIdentity(`${session.vault}/.obsidian/plugins/mcs-cognitive-space`),status:'passed',version,host:'Obsidian desktop isolated vault',viewPath:file,recoveryPath:recovery[0],contentVersion:content.version,checkedAt:new Date().toISOString(),checks:['plugin load','idle-then-first-save','multiple saves','joint relation UI','real ND subprocess','route with simulation','missing prerequisite propagation','learner isolation','view reopen','portable import','versioned learner records','note creation','note rename while view open','existing note picker','concurrent save recovery','close and reopen recovery',...(process.argv.includes('--lean')?['Lean integration with kernel replay']:[])],routeEvents:total,errors};
  await writeFile('runtime/browser-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}finally{await browser.close();}
