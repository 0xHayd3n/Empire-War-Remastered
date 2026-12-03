// Published content is identity metadata only. Pixels stay in the user's private
// Universal library. No web search, hotlink or source download during play.
import {scopeOf} from './surface-still-key.js';
export const HD_SIZE=768;
export const characterScope=({profile,revision,edition})=>scopeOf({profile,revision,edition,recipe:'official-character-biref-hd-v2',bake:1,size:HD_SIZE});
const aliases = {
 'bail-organa':['Bail_Organa'], 'mon-mothma':['Mon_Mothma'], 'grand-admiral-thrawn':['Grand_Admiral_Thrawn','Thrawn'],
 'ask-aak':['Ask_Aak'], 'orn-free-taa':['Orn_Free_Taa'], 'onaconda-farr':['Onaconda_Farr'], 'passel-argente':['Passel_Argente'],
 'shu-mai':['Shu_Mai','Shu_Mai_Castell','CIS_GOVERNOR_SHU_MAI'], 'nute-gunray':['Nute_Gunray'], 'padme-amidala':['Padme_Amidala','Padme','Rep_Padme'],
 'san-hill':['San_Hill','CIS_GOVERNOR_SAN_HILL'], 'wat-tambor':['Wat_Tambor'], 'poggle-the-lesser':['Poggle_the_Lesser','Poggle'], 'lott-dod':['Lott_Dod'],
 'mas-amedda':['Mas_Amedda','Rep_GOVERNOR_MAS_AMEDDA'], 'nala-se':['Nala_Se','Rep_ENGINEER_NALA_SE'], 'po-nudo':['Po_Nudo'], 'mina-bonteri':['Mina_Bonteri'], 'riyo-chuchi':['Riyo_Chuchi'], 'rush-clovis':['Rush_Clovis'],
 'mee-deechi':['Mee_Deechi'], 'chi-eekway-papanoida':['Chi_Eekway_Papanoida'], 'lama-su':['Lama_Su'], 'king-katuunko':['King_Katuunko','Katuunko'], 'captain-panaka':['Captain_Panaka'], 'janus-greejatus':['Janus_Greejatus']
};
const ids = new Map(Object.entries(aliases).flatMap(([slug,names])=>names.flatMap(n=>[n,n+'_Team',n+'_Company'].map(id=>[id.toUpperCase(),slug]))));
export const characterSlug=(type,kind)=>kind==='unit' && type && !/structure|spaceunit|squadron/i.test(type.tag||'') ? ids.get(type.name?.toUpperCase())||'' : '';
export const characterKey=(slug,source)=>JSON.stringify(['character',source,slug]);
export const databankPage=slug=>'https://www.starwars.com/databank/'+slug;
