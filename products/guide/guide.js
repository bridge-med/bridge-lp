/* 製品の使い方の案内の「選んで確かめる」例(押したときだけ表示を替える。通信・保存はしない)。JS がなければ details の中の一覧がそのまま読める */
for(const panel of document.querySelectorAll('[data-product-demo]')){
 const buttons=[...panel.querySelectorAll('button[data-option]')],output=panel.querySelector('[data-product-result]');
 const details=panel.querySelector('details');
 if(!buttons.length||!output||!details)continue;
 panel.classList.add('guide-enhanced');
 for(const button of buttons)button.addEventListener('click',()=>{
  for(const b of buttons)b.setAttribute('aria-pressed',String(b===button));
  const answer=document.getElementById(button.dataset.option);
  output.textContent=answer?.textContent??'';
  output.classList.remove('guide-turn'); requestAnimationFrame(()=>output.classList.add('guide-turn'));
 });
}
