// A damaged or partially copied developer checkout must not prevent opening/exporting the author's work.
// Release verification still requires the three exact, reviewed WebP files.
const imported = import.meta.glob<string>(['./combatArt/arena.webp','./combatArt/male.webp','./combatArt/female.webp'],{eager:true,import:'default'})
function missing(label:string){return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 360"><rect width="600" height="360" fill="#172925"/><text x="300" y="180" text-anchor="middle" fill="#d6ceb4" font-size="19">'+label+'</text></svg>')}
export const arena=imported['./combatArt/arena.webp']||missing('默认场景文件缺失')
export const male=imported['./combatArt/male.webp']||missing('默认男侠立绘缺失')
export const female=imported['./combatArt/female.webp']||missing('默认女侠立绘缺失')
