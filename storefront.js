(() => {
  const menu = document.querySelector('#store-mobile-menu');
  const menuButton = document.querySelector('[data-store-menu]');
  const search = document.querySelector('.header-search');
  const header = document.querySelector('.store-header-wrapper');
  let menuOrigin, menuTimer;
  function closeMenu() {
    if (!menu || menu.hidden) return;
    menu.hidden = true; menuButton.setAttribute('aria-expanded','false'); menuButton.setAttribute('aria-label','Open menu');
    if (menuOrigin?.isConnected) menuOrigin.focus();
  }
  menuButton?.addEventListener('click', () => {
    if (!menu.hidden) { closeMenu(); return; }
    menuOrigin = document.activeElement; menu.hidden = false;
    menu.style.top = Math.max(0,header.getBoundingClientRect().bottom)+'px';
    menuButton.setAttribute('aria-expanded','true'); menuButton.setAttribute('aria-label','Close menu');
    menu.querySelector('summary,a').focus();
  });
  menu?.addEventListener('click',event => { if(event.target===menu)closeMenu(); });
  matchMedia('(min-width:990px)').addEventListener('change',event=>{if(event.matches)closeMenu();});
  document.querySelector('[data-close-search]')?.addEventListener('click',()=>{search.open=false;search.querySelector('summary').focus();});
  search?.addEventListener('toggle',()=>{if(search.open){closeMenu();document.querySelector('#header-search-input').focus();}});
  document.addEventListener('click',event=>{document.querySelectorAll('.men-menu[open],.collection-filter[open]').forEach(el=>{if(!el.contains(event.target))el.open=false;});});
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'){closeMenu();if(search?.open){search.open=false;search.querySelector('summary').focus();}document.querySelectorAll('.men-menu[open],.collection-filter[open]').forEach(el=>{el.open=false;el.querySelector('summary').focus();});}
    if(event.key==='Tab'&&menu&&!menu.hidden){const controls=[menuButton,...menu.querySelectorAll('summary,a[href]')].filter(el=>el.getClientRects().length);const first=controls[0],last=controls.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}
  });
  let lastScroll = Math.max(0, scrollY);
  function resizeLogo() {
    const y = Math.max(0, scrollY);
    if (y > 40 && Math.abs(y - lastScroll) < 5) return;
    header?.classList.toggle('logo-small', y > 40 && y > lastScroll);
    lastScroll = y;
  }
  window.addEventListener('scroll', resizeLogo, {passive:true});
  // Same reveal timing and viewport margin as the supplied theme; observe dynamic cards too.
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const observer=new IntersectionObserver(entries=>{entries.forEach((entry,index)=>{if(entry.isIntersecting){entry.target.classList.remove('scroll-trigger--offscreen');if(entry.target.hasAttribute('data-cascade'))entry.target.style.setProperty('--animation-order',index);observer.unobserve(entry.target);}else entry.target.classList.add('scroll-trigger--offscreen');});},{rootMargin:'0px 0px -50px 0px'});
  const seen=new WeakSet();
  function observe(root=document){if(reduced.matches)return;root.querySelectorAll('.scroll-trigger,.product-card').forEach(el=>{if(seen.has(el))return;seen.add(el);el.classList.add('scroll-trigger');if(el.classList.contains('product-card'))el.classList.add('animate--slide-in');observer.observe(el);});}
  observe();
  const grid=document.querySelector('#product-grid');
  if(grid)new MutationObserver(()=>observe(grid)).observe(grid,{childList:true});
  const brandTrack=document.querySelector('.collection-list');
  if(brandTrack){
    const prev=document.querySelector('[data-brand-prev]'), next=document.querySelector('[data-brand-next]');
    const current=document.querySelector('.slider-counter--current'), total=document.querySelector('.slider-counter--total');
    let step, last, page;
    function update(){
      const max=brandTrack.scrollWidth-brandTrack.clientWidth;
      const offset=Math.abs(brandTrack.scrollLeft);
      last=Math.ceil(max/step);
      page=offset>=max-1 ? last : Math.min(Math.round(offset/step),Math.max(0,last-1));
      if(current)current.textContent=page+1;
      if(total)total.textContent=last+1;
      if(prev)prev.disabled=page===0;
      if(next)next.disabled=page===last;
    }
    function measure(){
      const [first,second]=brandTrack.children;
      step=Math.abs(second?.offsetLeft-first?.offsetLeft)||brandTrack.clientWidth||1;
      update();
    }
    function move(delta){
      const direction=getComputedStyle(brandTrack).direction==='rtl' ? -1 : 1;
      brandTrack.scrollTo({left:direction*(page+delta)*step,behavior:reduced.matches?'instant':'smooth'});
    }
    prev?.addEventListener('click',()=>move(-1));
    next?.addEventListener('click',()=>move(1));
    brandTrack.addEventListener('scroll',update,{passive:true});
    window.addEventListener('resize',measure);
    measure();
  }
  const cartCounts=document.querySelectorAll('.cart-count');const updateCounts=()=>cartCounts.forEach(el=>el.classList.toggle('is-empty',el.textContent==='0'));updateCounts();cartCounts.forEach(el=>new MutationObserver(updateCounts).observe(el,{childList:true}));
  const filters={inStock:false,min:0,max:Infinity,sort:'featured'};
  window.bondokStoreFilter = rows => {
    let filtered=rows.filter(p=>(!filters.inStock||p.stock>0)&&Number(p.price)>=filters.min&&Number(p.price)<=filters.max);
    const sorts={'price-ascending':(a,b)=>a.price-b.price,'price-descending':(a,b)=>b.price-a.price,'title-ascending':(a,b)=>a.name.localeCompare(b.name),'title-descending':(a,b)=>b.name.localeCompare(a.name),'newest':(a,b)=>b.id-a.id,'best-selling':(a,b)=>(b.unitsSold||0)-(a.unitsSold||0)};
    if(sorts[filters.sort])filtered.sort(sorts[filters.sort]);
    const count=document.querySelector('[data-product-count]');if(count)count.textContent=filtered.length+' products';
    return filtered;
  };
  const refresh=()=>{if(typeof renderProducts==='function')renderProducts();};
  document.querySelector('#store-sort')?.addEventListener('change',event=>{filters.sort=event.target.value;refresh();});
  document.querySelector('[data-stock-filter]')?.addEventListener('change',event=>{filters.inStock=event.target.checked;refresh();});
  document.querySelector('[data-apply-price]')?.addEventListener('click',()=>{const min=document.querySelector('[data-price-min]'),max=document.querySelector('[data-price-max]');filters.min=Math.max(0,Number(min.value)||0);filters.max=max.value===''?Infinity:Math.max(filters.min,Number(max.value)||0);refresh();document.querySelectorAll('.collection-filter').forEach(el=>el.open=false);});
  const filterDialog=document.querySelector('.store-filter-dialog'),mobileForm=document.querySelector('#mobile-filter-form');
  document.querySelector('[data-filter-toggle]')?.addEventListener('click',()=>filterDialog.showModal());
  document.querySelector('[data-filter-close]')?.addEventListener('click',()=>filterDialog.close());
  filterDialog?.addEventListener('click',e=>{if(e.target===filterDialog)filterDialog.close();});
  mobileForm?.addEventListener('submit',e=>{e.preventDefault();filters.inStock=mobileForm.elements.inStock.checked;filters.min=Math.max(0,Number(mobileForm.elements.minPrice.value)||0);filters.max=mobileForm.elements.maxPrice.value===''?Infinity:Math.max(filters.min,Number(mobileForm.elements.maxPrice.value)||0);filters.sort=mobileForm.elements.sort.value;document.querySelector('#store-sort').value=filters.sort;document.querySelector('[data-stock-filter]').checked=filters.inStock;refresh();filterDialog.close();});
  mobileForm?.addEventListener('reset',()=>{filters.inStock=false;filters.min=0;filters.max=Infinity;filters.sort='featured';document.querySelector('#store-sort').value='featured';document.querySelector('[data-stock-filter]').checked=false;refresh();});
  document.addEventListener('error',event=>{const el=event.target;if(el instanceof HTMLImageElement&&el.matches('.product-image,.detail-zoom img,.detail-thumbnails img,.cart-item img,.checkout-item img')&&el.getAttribute('src')&&el.dataset.imageFallback!=='true'){el.dataset.imageFallback='true';el.src='images/product-placeholder.svg';}},{capture:true});
  document.querySelectorAll('.product-image,.detail-zoom img,.detail-thumbnails img').forEach(el=>{if(el.complete&&el.naturalWidth===0&&el.getAttribute('src'))el.dispatchEvent(new Event('error'));});
  const detail=document.querySelector('#product-detail');
  function enhanceProduct(){
    if(!detail)return;
    detail.querySelectorAll('#product-size,#product-color').forEach(select=>{
      if(select.dataset.pills)return;select.dataset.pills='true';select.classList.add('store-native-variant');
      const group=document.createElement('div');group.className='store-variant-pills';group.setAttribute('role','group');group.setAttribute('aria-label',select.name==='size'?'Size':'Color');
      Array.from(select.options).filter(option=>option.value).forEach(option=>{const button=document.createElement('button');button.type='button';button.textContent=option.value;button.disabled=option.disabled;button.setAttribute('aria-pressed',String(select.value===option.value));button.addEventListener('click',()=>{select.value=option.value;select.dispatchEvent(new Event('change',{bubbles:true}));});group.append(button);});
      select.insertAdjacentElement('afterend',group);
      select.addEventListener('change',()=>group.querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',String(button.textContent===select.value))));
      select.addEventListener('invalid',()=>group.querySelector('button:not(:disabled)')?.focus());
    });
    const quantity=detail.querySelector('#product-quantity');if(quantity&&!quantity.dataset.stepper){quantity.dataset.stepper='true';const wrapper=document.createElement('div');wrapper.className='store-quantity';quantity.before(wrapper);const minus=document.createElement('button'),plus=document.createElement('button');minus.type=plus.type='button';minus.textContent='−';plus.textContent='+';minus.setAttribute('aria-label','Decrease quantity');plus.setAttribute('aria-label','Increase quantity');wrapper.append(minus,quantity,plus);minus.addEventListener('click',()=>{if(Number(quantity.value)>Number(quantity.min||1))quantity.stepDown();quantity.dispatchEvent(new Event('change',{bubbles:true}));});plus.addEventListener('click',()=>{if(!quantity.max||Number(quantity.value)<Number(quantity.max))quantity.stepUp();quantity.dispatchEvent(new Event('change',{bubbles:true}));});}
  }
  if(detail){new MutationObserver(enhanceProduct).observe(detail,{childList:true,subtree:true});enhanceProduct();}
  if(grid?.children.length)refresh();
})();
