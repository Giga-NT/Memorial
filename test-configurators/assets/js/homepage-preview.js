(function(){
  const frame=document.getElementById('giga-3d-preview');
  if(!frame)return;
  const load=()=>{if(frame.dataset.loaded)return;frame.dataset.loaded='1';frame.src=frame.dataset.src;};
  if('IntersectionObserver' in window){
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting)){load();observer.disconnect();}
    },{rootMargin:'250px'});
    observer.observe(frame);
  }else{frame.src=frame.dataset.src;}
})();
