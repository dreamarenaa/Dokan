/** Run on Node 22+: node --experimental-strip-types scripts/test-mosaic-layout.mjs */
import {makeMosaicLayout} from '../src/storefront/mosaic-layout.ts';
let checks=0;
for(let count=1;count<=40;count++)for(let seed=0;seed<30;seed++){
 const ratios=Array.from({length:count},(_,i)=>[.12,.25,.39,.52,.7,1,1.3,1.8,2.4,3.9,5.3][(i*7+seed*3)%11]);
 const layout=makeMosaicLayout(ratios,`test-${seed}`);
 const grid=new Set();
 const mark=(x,y)=>{if(y<0||y>=4||x<0||x>=layout.cols)throw Error(`out of bounds: ${x},${y}`);const key=`${x},${y}`;if(grid.has(key))throw Error(`overlap: ${key}`);grid.add(key)};
 for(const photo of layout.photos)for(let y=photo.y;y<photo.y+photo.h;y++)for(let x=photo.x;x<photo.x+photo.w;x++)mark(x,y);
 for(const fill of layout.fillers){if(fill.path&&!fill.path.includes('Q'))throw Error('invalid united tile path');for(const [dx,dy] of fill.cells)mark(fill.x+dx,fill.y+dy)}
 if(layout.photos.length!==count)throw Error('a photo is missing');
 if(grid.size!==layout.cols*4)throw Error('a cell was not covered');
 if(count<=2&&layout.cols!==4)throw Error('small products should not scroll');
 for(let i=1;i<count;i++)if(layout.photos[i].x<layout.photos[i-1].x)throw Error('photo order went backwards');
 checks++;
}
console.log(`Chooneh mosaic passed ${checks} layouts (1–40 images, 30 ratio mixes each).`);
