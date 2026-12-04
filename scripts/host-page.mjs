/**
 * 主窗口解析。
 *
 * Obsidian 1.14 会把「设置」渲染到独立窗口，插件也可能开出弹出页面，
 * 所以 `browser.contexts()[0].pages()[0]` 不再是主窗口。这里按库路径认人：
 * 只有能读到目标测试库 `app.vault` 的那个页面才是主窗口。
 * 找不到匹配时回落到第一个页面，让调用方按原样报错。
 *
 * 刚启动实例时渲染进程还没装好 `app`，`app?.x` 会因为标识符未定义直接抛错，
 * 所以先在页面里判 `typeof`，再返回 null 让调用方重试。
 */
export async function hostPage(browser,vault,attempts=20){
  const pages=[];
  for(const context of browser.contexts())for(const page of context.pages())pages.push(page);
  for(const page of pages){
    for(let i=0;i<attempts;i++){
      const base=await page.evaluate(()=>typeof app==='undefined'?null:(app.vault?.adapter?.getBasePath?.()??null)).catch(()=>null);
      if(base&&(!vault||base===vault))return page;
      if(base===null)await new Promise(done=>setTimeout(done,500));
      else break;
    }
  }
  for(const page of pages){
    const base=await page.evaluate(()=>typeof app==='undefined'?null:(app.vault?.adapter?.getBasePath?.()??null)).catch(()=>null);
    if(base)return page;
  }
  return pages[0]??null;
}
