// The link encodes only the public round seed. No recordings or account data leave the device.
import QRCode from './assets/qr.js';
async function image(path){
 const el=new Image();el.src=path;await el.decode();return el;
}
export async function postcard(rounds,answers,rank,link){
 const [scene,radio,brand]=await Promise.all(['assets/river-radio.webp','assets/tune-in.webp','assets/voice-wordmark.webp'].map(image));
 const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1440;
 const c=canvas.getContext('2d'),ink='#153e35',paper='#fff9ec',red='#ba3f25',gold='#ffca55';
 function rect(x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h)}
 function text(value,x,y,px,color=ink,serif=false,max=900){
  c.font='bold '+px+'px '+(serif?'"KaiTi","STKaiti",serif':'"PingFang SC","Microsoft YaHei",sans-serif');
  c.fillStyle=color;c.fillText(value,x,y,max);
 }
 rect(0,0,1080,1440,ink);rect(25,25,1030,1390,paper);
 c.drawImage(scene,49,48,982,650);
 c.drawImage(brand,84,81,268,85);
 text('听声辩位',82,285,104,ink,true);
 const score=answers.filter(Boolean).length*20;
 c.drawImage(radio,432,220,575,384);
 c.save();c.translate(243,473);c.rotate(-.12);c.fillStyle=gold;c.strokeStyle=ink;c.lineWidth=5;
 c.beginPath();c.arc(0,0,138,0,2*Math.PI);c.fill();c.stroke();
 c.setLineDash([5,9]);c.lineWidth=3;c.beginPath();c.arc(0,0,124,0,2*Math.PI);c.stroke();
 c.textAlign='center';text(score+' 分',0,2,71,ink,true);text(rank,0,62,33,red,false,207);c.restore();
 text('我的乡音足迹',75,795,52,ink,true);
 c.textAlign='right';text('答对 '+answers.filter(Boolean).length+' / 5 站',992,792,32);
 c.textAlign='left';
 rounds.forEach(({row},n)=>{
  const y=897+n*87;const color=answers[n]?ink:red;
  c.fillStyle=color;c.beginPath();c.arc(108,y-15,29,0,2*Math.PI);c.fill();
  c.textAlign='center';text(answers[n]?'✓':'×',108,y-4,31,paper);c.textAlign='left';
  text(row.city,165,y,38,ink,false,264);text(row.lang,454,y-5,26,ink,false,185);
 });
 const qr=new QRCode(0,0);qr.addData(link);qr.make();
 const size=qr.getModuleCount(),px=Math.floor(341/(size+8));
 rect(667,885,342,342,'#ffffff');
 const edge=Math.floor((342-size*px)/2);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(qr.isDark(y,x))rect(667+edge+x*px,885+edge+y*px,px,px,'#09251e');
 c.textAlign='center';text('扫码挑战同一局',838,1278,34,ink);
 rect(66,1333,950,3,ink);
 text('方 言 中 国   ·   听 见 你 的 家 乡',540,1383,26,ink,true);
 const a=document.createElement('a');a.href=canvas.toDataURL('image/png');a.download='方言中国-我的乡音足迹.png';a.click();
}