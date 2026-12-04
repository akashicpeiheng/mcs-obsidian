import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compileContentLibrary as desktop} from '../src/content-library.mjs';
import {loadContentLibrary,readContentSources} from '../upstream/mcs-web/core/content-library.mjs';
import {compileContentLibrary as shared} from '../upstream/mcs-web/shared/content-documents.mjs';
import {formatContentDocument} from '../upstream/mcs-web/shared/content-documents.mjs';
import bundled from '../src/generated/object-documents.json' with {type:'json'};
test('desktop and website share implementation and identical M/L identities',()=>{
  assert.equal(desktop,shared);
  assert.deepEqual(desktop(readContentSources()),loadContentLibrary());
  assert.deepEqual(desktop(bundled),loadContentLibrary());
});
test('legacy mcs-node-id is not promoted to a new object identity',()=>{
  const sources=readContentSources();sources[0]={...sources[0],markdown:'---\nmcs-node-id: legacy:node\n---\n\n'+sources[0].markdown};
  const lib=desktop(sources);assert(!lib.objects.some(o=>o.id==='legacy:node'));assert(!lib.nodes.some(n=>n.id==='legacy:node'));
});
test('desktop reads v2 inherited bindings using the website protocol',()=>{
  const source={schema:'mcs-object/2',id:'obj:desktop:bound',version:'1',title:'bound',language:'mcs-formal/1',grammar:'mcs-object-grammar/2',scale:'atom',context:{signature:'test/1',bases:['o','R'],constants:[],bound:['R']},definitions:[],assumptions:[],declarations:[{id:'value',kind:'term',type:'R',expression:['b',0,'R'],status:'DEF'}],references:[],members:[],imports:[],exports:[],links:[],lean:[],construction:{kind:'b',inputs:[]}};
  const input=[{markdown:formatContentDocument(source,'# bound')}],lib=desktop(input);
  assert.deepEqual(lib,shared(input));assert.deepEqual(lib.objects[0].normalizedContext.bound,['R']);
  assert.equal(lib.objects[0].declarations[0].constructionCount,0);assert.match(lib.objects[0].declarations[0].source,/⊢/);
});
