import {chromium} from 'playwright-core';
import {readFile,writeFile,cp} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import assert from 'node:assert/strict';
import {hostPage} from './host-page.mjs';
import {readContentSources} from '../upstream/mcs-web/core/content-library.mjs';
import {compileContentLibrary} from '../upstream/mcs-web/shared/content-documents.mjs';

const session=JSON.parse(await readFile('runtime/obsidian-session.json'));
assert(resolve(session.vault).startsWith(resolve('runtime')+sep),'must use isolated test vault');
const browser=await chromium.connectOverCDP(`http://127.0.0.1:${session.port}`);
try{
  const page=await hostPage(browser,session.vault);page.setDefaultTimeout(15000);
  assert.equal(await page.evaluate(()=>app.vault.adapter.getBasePath()),session.vault);
  const trust=page.getByRole('button',{name:'Trust author and enable plugins'});
  if(await trust.count())await trust.click();
  await page.waitForFunction(()=>app.plugins.plugins['mcs-cognitive-space']);
  await page.evaluate(async()=>{for(const type of ['mcs-formal-content','markdown'])for(const leaf of app.workspace.getLeavesOfType(type))await leaf.detach();await app.plugins.unloadPlugin('mcs-cognitive-space');});
  await cp(resolve('dist'),resolve(session.vault,'.obsidian/plugins/mcs-cognitive-space'),{recursive:true});
  await page.evaluate(async()=>{await app.plugins.loadPlugin('mcs-cognitive-space');});
  await page.evaluate(()=>{app.setting.close();app.commands.executeCommandById('mcs-cognitive-space:open-formal-content');});
  const ui=page.locator('.mcs-content-library').last();
  await ui.getByRole('heading',{name:'形式对象与阅读节点',exact:true}).waitFor();
  await ui.getByRole('button',{name:'右单位律下的左乘单射性',exact:true}).click();
  assert(await ui.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'formal content must wrap within the Obsidian pane');
  assert((await ui.innerText()).includes('MCS.Expected.rightUnitInjective'));
  await ui.getByRole('button',{name:'左乘单射性的证明与形式边界',exact:true}).click();
  await ui.getByRole('heading',{name:'本篇引用',exact:true}).waitFor();
  await ui.getByRole('button',{name:'右单位律下的左乘单射性',exact:true}).click();
  const sources=readContentSources(),expected=compileContentLibrary(sources);
  await page.evaluate(async sources=>{
    const folders = new Set(['mcs-content']);
    for (const {path} of sources) {
      const parts = path.split('/').slice(0, -1);
      let parent = 'mcs-content';
      for (const part of parts) { parent += '/' + part; folders.add(parent); }
    }
    for (const folder of folders) if (!app.vault.getAbstractFileByPath(folder)) await app.vault.createFolder(folder);
    for(const source of sources){const path='mcs-content/'+source.path,old=app.vault.getAbstractFileByPath(path);if(old)await app.vault.modify(old,source.markdown);else await app.vault.create(path,source.markdown);}
  },sources);
  await ui.getByRole('button',{name:'读取当前库的 mcs-content',exact:true}).click();
  await ui.getByRole('heading',{name:'形式对象与阅读节点',exact:true}).waitFor();
  const actual=await page.evaluate(()=>{const l=app.workspace.getLeavesOfType('mcs-formal-content')[0].view.library;return {objectVersion:l.objectVersion,learningVersion:l.learningVersion,objects:l.objects.length,nodes:l.nodes.length};});
  assert.deepEqual(actual,{objectVersion:expected.objectVersion,learningVersion:expected.learningVersion,objects:8,nodes:3});
  await ui.getByRole('button',{name:'右单位律下的左乘单射性',exact:true}).click();
  await page.screenshot({path:'runtime/content-desktop.png',fullPage:true});
  // Native Markdown renderer recognizes both code blocks; test the checked jump.
  for(const path of ['objects/group-injective.md','nodes/injective-proof.md']){
    await page.evaluate(async path=>{const leaf=app.workspace.getLeaf('tab');await leaf.openFile(app.vault.getAbstractFileByPath('mcs-content/'+path),{state:{mode:'preview'}});},path);
    const button=page.getByRole('button',{name:'核对并打开',exact:true}).last();await button.waitFor();await button.click();
    await ui.getByRole('button',{name:'文档目录',exact:true}).waitFor();
  }
  // Invalid local formal input must fail, with no fallback to bundled content.
  await page.evaluate(async()=>{const f=app.vault.getAbstractFileByPath('mcs-content/objects/group-e.md');await app.vault.modify(f,(await app.vault.read(f)).replace('"source": "e"','"source": "unknown"'));});
  await ui.getByRole('button',{name:'读取当前库的 mcs-content',exact:true}).click();
  await ui.getByRole('alert').waitFor();
  assert((await ui.innerText()).includes('文档未通过校验'));
  // Restore just the fixture file and return to the valid library.
  await page.evaluate(async source=>{await app.vault.modify(app.vault.getAbstractFileByPath('mcs-content/'+source.path),source.markdown);},sources.find(s=>s.path==='objects/group-e.md'));
  await ui.getByRole('button',{name:'重新读取当前库',exact:true}).click();
  await ui.getByRole('heading',{name:'形式对象与阅读节点',exact:true}).waitFor();
  await writeFile('runtime/content-desktop-report.json',JSON.stringify({status:'passed',...actual,checks:['bundled offline navigation','same Markdown and hashes','native object/node code blocks','invalid formal input rejected'],checkedAt:new Date().toISOString()},null,2));
  console.log('passed: Obsidian offline content, matching M/L hashes, both code-block panels, navigation and invalid-input rejection');
}finally{await browser.close();}
