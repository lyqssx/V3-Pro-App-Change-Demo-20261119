const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
function load(saved = {}, search = '') {
  const storage = new Map(Object.entries(saved));
  const notices = [];
  const root = {querySelector(){return null;},appendChild(el){notices.push(el.textContent);}};
  const ctx = {state:{page:'control'},location:{search},navigator:{language:'en-US'},URLSearchParams,Promise,Number,JSON,
    localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},
    document:{readyState:'loading',querySelector:()=>null,getElementById:()=>root,addEventListener(){},createElement:()=>({setAttribute(){},remove(){}})},
    setTimeout(fn){if(typeof fn==='function')fn();return 1;},clearTimeout(){}};
  ctx.window = ctx; ctx.v4View=()=>{};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../device-settings.js'),'utf8'),ctx);
  return {ctx,api:ctx.V3ProSettings,notices,storage};
}
test('adaptive acknowledgement updates the shared night-light presentation and persists', async()=>{
  const {ctx,api,storage}=load();
  assert.equal(api.adaptiveEnabled(),true);
  const command=api.setAdaptiveBrightness(false);
  assert.equal(api.adaptiveEnabled(),true,'must wait for the device acknowledgement');
  assert.equal(await command,true);
  assert.equal(ctx.state.v3ProCapabilities.adaptiveBrightness,false);
  assert.equal(JSON.parse(storage.get('v3-pro-device-settings')).adaptive,false);
  assert.equal(await api.setAdaptiveBrightness(true),true);
  assert.equal(ctx.state.v3ProCapabilities.adaptiveBrightness,true);
});
test('failure, timeout, travel lock and disconnection preserve device settings', async()=>{
  for(const [search,message] of [['?command-result=failed','Unable to complete the action. Please try again.'],['?command-result=timeout','The request timed out. Please try again.'],['?travel-lock=1','Device locked. Please unlock it on the device.'],['?device-connected=0','Device not connected.']]){
    const {ctx,api,notices}=load();ctx.location.search=search;
    assert.equal(await api.setAdaptiveBrightness(false),false);
    assert.equal(api.adaptiveEnabled(),true);
    assert.equal(await api.setBrightness(70),false);
    assert.equal(api.snapshot().brightness,50);
    assert.equal(await api.setLeakAlerts(false),false);
    assert.equal(api.leakAlertsEnabled(),true);
    assert.ok(notices.includes(message));
  }
});
test('screen brightness is 5–80 percent and device reports refresh shared state',async()=>{
  const {ctx,api}=load();
  await api.setBrightness(0);assert.equal(api.snapshot().brightness,5);
  await api.setBrightness(100);assert.equal(api.snapshot().brightness,80);
  api.reportBrightness({brightness:35,adaptive:false});
  assert.equal(ctx.state.v3ProCapabilities.screenBrightness,35);
  assert.equal(ctx.state.v3ProCapabilities.adaptiveBrightness,false);
});
test('old removed automatic-on setting cannot survive in saved preferences', async()=>{
  const {api,storage}=load({'v3-pro-device-settings':JSON.stringify({nightAuto:true,adaptive:false,brightness:95})});
  assert.equal(api.adaptiveEnabled(),false);
  assert.equal(api.snapshot().brightness,80);
  await api.setAdaptiveBrightness(true);
  assert.equal('nightAuto' in JSON.parse(storage.get('v3-pro-device-settings')),false);
});
test('device language changes only after acknowledgement and is stored on the device',async()=>{
  const {ctx,api,storage}=load();
  assert.equal(api.deviceLanguage(),'en');
  const command=api.setDeviceLanguage('zh-CN');
  assert.equal(api.deviceLanguage(),'en','must not present an unacknowledged language as active');
  assert.equal(await command,true);
  assert.equal(api.deviceLanguage(),'zh-CN');
  assert.equal(api.deviceLanguageLabel(),'简体中文');
  assert.equal(storage.get('v3-pro-device-language'),'zh-CN');
  assert.equal(ctx.state.v3ProCapabilities.deviceLanguage,'zh-CN');
  api.refreshDeviceState();
  assert.equal(api.deviceLanguage(),'zh-CN');
});
test('travel lock, disconnection and unsupported values preserve the reported device language',async()=>{
  for(const search of ['?travel-lock=1','?device-connected=0']){
    const {api,storage}=load({'v3-pro-device-language':'en'},search);
    assert.equal(await api.setDeviceLanguage('fr'),false);
    assert.equal(api.deviceLanguage(),'en');
    assert.equal(storage.get('v3-pro-device-language'),'en');
  }
  const {api}=load();
  assert.equal(await api.setDeviceLanguage('not-supported'),false);
  assert.equal(api.reportDeviceLanguage('not-supported'),false);
  assert.equal(api.deviceLanguage(),'en');
});
test('generic settings failure and timeout do not affect language changes',async()=>{
  for(const result of ['failed','timeout']){
    const {api}=load({},'?command-result='+result);
    assert.equal(await api.setDeviceLanguage('fr'),true);
    assert.equal(api.languageFlowState().stage,'direct-success');
    assert.equal(api.deviceLanguage(),'fr');
  }
});
test('installed language package shows loading then success and Got it returns to settings',async()=>{
  const {ctx,api}=load({'v3-pro-device-language':'en'},'?language-package=available&language-result=success');
  const operation=api.setDeviceLanguage('ja');
  assert.equal(api.languageFlowState().stage,'direct-loading');
  assert.equal(api.deviceLanguage(),'en');
  assert.equal(await operation,true);
  assert.equal(api.languageFlowState().stage,'direct-success');
  assert.equal(api.deviceLanguage(),'ja');
  api.acknowledgeLanguageResult();
  assert.equal(ctx.state.page,'settings');
  assert.equal(api.deviceLanguage(),'ja');
});
test('installed language package failure keeps the device language and Got it returns to settings',async()=>{
  const {ctx,api}=load({'v3-pro-device-language':'en'},'?language-package=available&language-result=failed');
  assert.equal(await api.setDeviceLanguage('fr'),false);
  assert.equal(api.languageFlowState().stage,'direct-failed');
  assert.equal(api.deviceLanguage(),'en');
  api.acknowledgeLanguageResult();
  assert.equal(ctx.state.page,'settings');
  assert.equal(api.deviceLanguage(),'en');
});
test('missing language package uses OTA confirmation, download, installation and success',async()=>{
  const {ctx,api}=load({'v3-pro-device-language':'en'},'?language-package=ota&language-result=success');
  assert.equal(await api.setDeviceLanguage('de'),true);
  assert.equal(api.languageFlowState().stage,'ota-confirm');
  assert.equal(api.deviceLanguage(),'en');
  assert.equal(await api.startLanguageOta(),true);
  assert.equal(api.languageFlowState().stage,'ota-success');
  assert.equal(api.deviceLanguage(),'de');
  api.acknowledgeLanguageResult();
  assert.equal(ctx.state.page,'settings');
});
test('OTA download failure can retry without changing the reported language',async()=>{
  const {ctx,api}=load({'v3-pro-device-language':'en'},'?language-package=ota&language-result=download-failed');
  await api.setDeviceLanguage('es');
  assert.equal(await api.startLanguageOta(),false);
  assert.equal(api.languageFlowState().stage,'ota-download-failed');
  assert.equal(api.deviceLanguage(),'en');
  ctx.location.search='?language-package=ota&language-result=success';
  assert.equal(await api.startLanguageOta(),true);
  assert.equal(api.languageFlowState().stage,'ota-success');
  assert.equal(api.deviceLanguage(),'es');
});
test('OTA installation failure retries installation and cancel preserves the original language',async()=>{
  const {ctx,api}=load({'v3-pro-device-language':'en'},'?language-package=ota&language-result=install-failed');
  await api.setDeviceLanguage('zh-TW');
  assert.equal(await api.startLanguageOta(),false);
  assert.equal(api.languageFlowState().stage,'ota-install-failed');
  assert.equal(api.deviceLanguage(),'en');
  ctx.location.search='?language-package=ota&language-result=success';
  assert.equal(await api.startLanguageOta(),true);
  assert.equal(api.languageFlowState().stage,'ota-success');
  assert.equal(api.deviceLanguage(),'zh-TW');
  await api.setDeviceLanguage('fr');
  api.cancelLanguageOta();
  assert.equal(ctx.state.page,'device-language');
  assert.equal(api.deviceLanguage(),'zh-TW');
});
