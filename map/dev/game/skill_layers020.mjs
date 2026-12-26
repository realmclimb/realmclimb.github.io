// 應用程式按武器載入。單獨匯入的測試與工作台維持同步建立介面。
export const layers = {}, spells = {}
const groups = {
  bo:()=>[import('../render/fx_bow.mjs')],
  tw:()=>[import('../render/fx_tw_flurry.mjs'),import('../render/fx_tw_sunder.mjs'),import('../render/fx_tw_whirl.mjs'),import('../render/fx_tw_back.mjs'),
          import('../render/fx_tw_back_ink.mjs')],
  gs:()=>[import('../render/fx_gs_wave.mjs'),import('../render/fx_gs_lunge.mjs'),
          import('../render/fx_gs_cleave.mjs'),import('../render/fx_gs_sky.mjs'),
          import('../render/fx_gs_guard.mjs'),import('../render/fx_gs_ward020.mjs'),import('../render/fx_gs_cleave_ink.mjs'),
          import('../render/fx_gs_sky020.mjs')],
  st:()=>[import('../render/fx_st_ice.mjs'),import('../render/fx_st_chain.mjs'),
          import('../render/fx_st_meteor.mjs'),import('../render/fx_st_bloom.mjs'),
          import('../render/fx_st_thunder.mjs'),import('../render/fx_st_nova.mjs'),
          import('../render/fx_st_meteor020.mjs'),import('../render/fx_st_bloom020.mjs'),
          import('../render/fx_st_chain020.mjs')]
}
const paints = new Set(['gsGuard','gsSever','iceSpear','twBack','gsSky','chainBolt','meteor','frostBloom','thunder','nova'])
export async function loadLayers(kind){
  for(const part of await Promise.all(groups[kind]())){
    Object.assign(layers,part)
    for(const name of Object.keys(part))if(paints.has(name))spells[name]=part[name]
  }
}
if(!globalThis.__rcPackMode)await Promise.all(Object.keys(groups).map(loadLayers))
