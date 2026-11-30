import { allowAuthAttempt, cookie, getUserSession, hash, readCredentials, readToken, register, sameHash, startUserSession, verifyCredentials } from './auth.js';

const title = 'Агентство недвижимости';
const statuses = {pending:'На модерации',published:'Опубликовано',hidden:'Скрыто',archived:'В архиве',new:'Новая',confirmed:'Подтверждена',closed:'Закрыта'};
const kinds = ['Квартира','Дом','Комната','Участок'];
const amenities = ['Балкон','Парковка','С мебелью','Лифт'];
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const rub = value => Number(value).toLocaleString('ru-RU') + ' ₽';
const asset = name => '/assets/' + name;
const options = (items, current) => items.map(([key,label]) => '<option value="'+esc(key)+'"'+(String(key)===String(current)?' selected':'')+'>'+esc(label)+'</option>').join('');
const btn = (href,label,style='') => '<a class="button '+style+'" href="'+esc(href)+'">'+esc(label)+'</a>';
const post = (path, fields, button, style='') => '<form method="post" action="'+path+'">'+Object.entries(fields).map(([k,v])=>'<input type="hidden" name="'+k+'" value="'+esc(v)+'">').join('')+'<button class="'+style+'">'+button+'</button></form>';
const field = (name,label,value='',type='text',extra='') => '<label>'+label+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+extra+'></label>';
const photo = (p,detail=false) => p.photo ? '<img class="photo '+(detail?'detail-photo':'')+'" src="'+esc(p.photo)+'" alt="'+esc(p.title)+'" '+(detail?'':'loading="lazy"')+'>' : '<div class="photo '+(detail?'detail-photo':'')+'">'+(detail?'Фото':'')+'</div>';
const map = address => '<div class="map"><strong>Карта</strong><a target="_blank" rel="noopener noreferrer" href="https://www.openstreetmap.org/search?query='+encodeURIComponent(address)+'">Открыть адрес на карте</a></div>';
const signin = path => '/login?next='+encodeURIComponent(path);
function page(label,body,user,notice='') {
  return new Response(`<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(label)} · ${title}</title><link rel="stylesheet" href="/style.css"><body><header><a class="brand" href="/">${title}<img src="${asset('e40f6.png')}" alt=""></a><nav aria-label="Основная навигация"><a href="/">Главная</a><a href="/catalog">Каталог</a><a href="/contacts">Контакты</a><a href="/submit">Подать объявление</a>${btn(user?'/account':'/login',user?'Личный кабинет':'Войти')}</nav></header><main>${notice?'<p class="notice wrap" role="status">'+esc(notice)+'</p>':''}${body}</main><footer>${title}<a href="/admin">Администрирование</a></footer></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','Content-Security-Policy':"default-src 'none'; style-src 'self'; img-src 'self' https:; form-action 'self'; frame-ancestors 'self'; base-uri 'none'"}});
}
const empty = (message) => '<p class="box muted">'+message+'</p>';
const returnTo = (candidate, fallback) => typeof candidate === 'string' && candidate.length <= 2000 &&
  /^\/(?:catalog(?:\?[^\r\n]*)?|properties\/\d+|account|submit(?:\?id=\d+)?)?$/.test(candidate) ? candidate : fallback;
function accountForm(registering, next) {
  const action = registering ? '/register' : '/login';
  const label = registering ? 'Регистрация' : 'Вход в личный кабинет';
  const alternative = (registering ? '/login' : '/register') + '?next=' + encodeURIComponent(next);
  return `<section class="narrow section"><div class="box stack"><h1>${label}</h1>
    <form class="stack" method="post" action="${action}">
      <input type="hidden" name="next" value="${esc(next)}">
      ${field('email','Email','','email','required maxlength="150" autocomplete="username"')}
      ${field('password','Пароль','','password','required minlength="12" maxlength="128" autocomplete="'+(registering?'new-password':'current-password')+'"')}
      ${registering?'<p class="muted">Используйте от 12 до 128 символов.</p>':''}
      <button>${registering?'Создать аккаунт':'Войти'}</button>
    </form><a href="${esc(alternative)}">${registering?'У меня уже есть аккаунт':'Зарегистрироваться'}</a>
  </div></section>`;
}
function favorite(p,user,ids,path) {
  const marked = ids.has(p.id);
  const label=marked?'Удалить из избранного':'В избранное';
  const icon='<img src="'+asset(marked?'29789.svg':'748e6.svg')+'" alt="'+label+'">';
  return user ? post('/favorites',{id:p.id,action:marked?'remove':'add',back:path},icon,'heart') : '<a class="heart" href="'+esc(signin(path))+'">'+icon+'</a>';
}
function cards(rows,user,ids,path) {
  return rows.map(p=>`<article class="card">${photo(p)}<div class="row between"><div><p class="price">${rub(p.price)}</p><div class="row">${btn('/properties/'+p.id,'Подробнее','compact')}${favorite(p,user,ids,path)}</div></div><div><strong>${esc(p.title)}</strong><br><small>${esc(p.city)}, ${esc(p.address)}<br>${p.rooms?esc(p.rooms)+' комн. · ':''}${esc(p.area)} м²${p.floor?' · '+esc(p.floor)+' эт.':''}</small></div></div></article>`).join('');
}
const kindOptions = value => options([['','Тип недвижимости'],...kinds.map(k=>[k,k])],value);
function home(rows,user,ids) {
  return `<section class="hero"><form class="box stack" action="/catalog"><h1>Найдите идеальную недвижимость</h1><div class="row"><input name="city" placeholder="Город" aria-label="Город"><select name="kind" aria-label="Тип недвижимости">${kindOptions('')}</select><input type="number" min="0" name="max" placeholder="Бюджет до" aria-label="Бюджет до"><button>Найти</button></div><a href="/catalog">Расширенные фильтры</a></form></section>
  <section class="wrap center benefits"><h2>Почему выбирают нас?</h2><div class="grid cols3">${[['7f3f4.png','Актуальная база','Мы регулярно обновляем каталог объектов.'],['e18a6.png','Профессиональные риелторы','Наши специалисты помогут подобрать объект.'],['1af9d.png','Юридическая поддержка','Сопровождаем сделку и проверяем документы.']].map(([img,h,p])=>'<article><img src="'+asset(img)+'" alt=""><h3>'+h+'</h3><p class="muted">'+p+'</p></article>').join('')}</div></section>
  <section class="wide section"><h2 class="center">Популярные предложения</h2><div class="grid cols3">${cards(rows,user,ids,'/')}</div></section>
  <section class="cta center"><h2>Продаёте или сдаёте недвижимость?</h2><p>Получите консультацию и оценку вашего объекта</p><form class="row" method="post" action="/inquiries"><input type="hidden" name="kind" value="consult"><input name="name" required maxlength="100" placeholder="Ваше имя" aria-label="Имя"><input name="phone" type="tel" required maxlength="40" placeholder="Ваш телефон" aria-label="Телефон"><button class="button">Отправить заявку</button></form></section>`;
}
const statusesOptions = (keys,current) => options(keys.map(k=>[k,statuses[k]]),current);
function filterPanel(q,count) {
  const num = (key,placeholder) => '<input name="'+key+'" type="number" min="0" placeholder="'+placeholder+'" aria-label="'+placeholder+'" value="'+esc(q.get(key))+'">';
  return `<div class="wide layout"><form class="box stack" action="/catalog"><h2 class="center">Фильтры</h2><fieldset><legend>Цена (₽)</legend><div class="row">${num('min','Цена от')}${num('max','Цена до')}</div></fieldset>${field('city','Город',q.get('city'),'text','placeholder="Введите город"')}
  <label>Тип недвижимости<select name="kind">${kindOptions(q.get('kind'))}</select></label><fieldset><legend>Количество комнат</legend>${[['','Любое'],['1','1 комната'],['2','2 комнаты'],['3','3 комнаты'],['4','4+ комнат']].map(([v,l])=>'<div><label><input type="radio" name="rooms" value="'+v+'" '+((q.get('rooms')||'')===v?'checked':'')+'> '+l+'</label></div>').join('')}</fieldset>
  <fieldset><legend>Дополнительные параметры</legend>${amenities.map(a=>'<div><label><input type="checkbox" name="amenity" value="'+a+'" '+(q.getAll('amenity').includes(a)?'checked':'')+'> '+a+'</label></div>').join('')}</fieldset><label>Ремонт<select name="condition">${options([['','Любой'],['Без ремонта','Без ремонта'],['С ремонтом','С ремонтом']],q.get('condition'))}</select></label>
  <fieldset><legend>Площадь (м²)</legend><div class="row">${num('areaMin','Площадь от')}${num('areaMax','Площадь до')}</div></fieldset><label>Сортировка<select name="sort">${options([['popular','По популярности'],['price','Сначала дешевле'],['expensive','Сначала дороже'],['new','Сначала новые']],q.get('sort')||'popular')}</select></label><button>Применить</button>${btn('/catalog','Сбросить','outline')}</form><section><h1>Найдено объектов: ${count}</h1>`;
}
function inquiryForm(kind,p,userEmail='') {
  return `<form class="stack" method="post" action="/inquiries"><input type="hidden" name="kind" value="${kind}">${p?'<input type="hidden" name="id" value="'+p.id+'">':''}${field('name','Ваше имя', '', 'text','required maxlength="100"')}${field('phone','Телефон','','tel','required maxlength="40"')}${field('email','Email',userEmail,'email','required maxlength="150"')}<label>Сообщение<textarea name="message" maxlength="1500" ${kind==='contact'?'required':''}></textarea></label><button>${kind==='view'?'Отправить заявку':'Отправить сообщение'}</button></form>`;
}
function detail(p,user,ids,email) {
  const address=p.city+', '+p.address;
  return `<div class="wrap split section"><div class="stack">${photo(p,true)}<article class="box"><h1>${esc(p.title)}</h1><p class="subtle">${esc(address)}</p><div class="grid cols2"><p>Площадь<br><small>${esc(p.area)} м²</small></p><p>Этаж<br><small>${esc(p.floor || '—')}</small></p><p>Комнаты<br><small>${esc(p.rooms || '—')}</small></p><p>Ремонт<br><small>${esc(p.condition)}</small></p></div><h3>Описание</h3><p class="break">${esc(p.description)}</p><p class="muted">${esc(p.amenities)}</p></article></div><aside class="stack"><div class="box stack"><small>Цена</small><div class="row between"><p class="price">${rub(p.price)}</p>${favorite(p,user,ids,'/properties/'+p.id)}</div><details><summary>Показать телефон</summary><p>${esc(p.phone)}</p></details>${btn('#view','Записаться на просмотр','outline')}<p class="muted">Агентство недвижимости</p></div>${map(address)}<div class="box" id="view"><h2>Заявка на просмотр</h2>${inquiryForm('view',p,email)}</div></aside></div>`;
}
function contacts() {
  return `<div class="wrap split section"><article class="box"><h1>Свяжитесь с нами</h1>${inquiryForm('contact')}</article><aside class="stack"><div class="box"><p>Главный офис<br><small>Москва, ул. Тверская, 12</small></p><p>Телефон<br><small>+7 (495) 123-45-67</small></p><p>Email<br><small>info@example.com</small></p><p>Режим работы<br><small>Пн–Пт 9:00–19:00 · Сб–Вс 10:00–17:00</small></p></div>${map('Москва, Тверская улица, 12')}</aside></div>`;
}
function propertyForm(p={},admin=false) {
  const val = (key,label,type='text',extra='required maxlength="150"') => field(key,label,p[key],type,extra);
  return `<form class="stack" method="post" action="${admin?'/admin/property':'/submit'}"><input type="hidden" name="id" value="${p.id||''}">
  <fieldset class="stack"><legend><strong>Основная информация</strong></legend>${val('title','Заголовок')}<label>Тип объекта<select name="kind" required>${kindOptions(p.kind)}</select></label><div class="grid cols2">${val('city','Город')}${val('address','Адрес')}${val('price','Цена, ₽','number','required min="1" max="999999999999"')}${val('area','Площадь, м²','number','required min="0.1" max="100000" step="0.1"')}${val('rooms','Комнаты','number','required min="0" max="50"')}${val('floor','Этаж (например, 5/9)','text','maxlength="30"')}</div><label>Ремонт<select name="condition">${options([['С ремонтом','С ремонтом'],['Без ремонта','Без ремонта']],p.condition)}</select></label>
  <div class="row">${amenities.map(a=>'<label><input type="checkbox" name="amenity" value="'+a+'" '+(p.amenities?.split(', ').includes(a)?'checked':'')+'> '+a+'</label>').join('')}</div><label>Описание<textarea name="description" required maxlength="3000">${esc(p.description)}</textarea></label></fieldset>
  <fieldset class="stack"><legend><strong>Фото</strong></legend>${val('photo','Ссылка на фотографию (HTTPS)','url','maxlength="500"')}</fieldset>
  <fieldset class="stack"><legend><strong>Контактная информация</strong></legend>${val('phone','Телефон для связи','tel','required maxlength="40"')}</fieldset>
  ${admin?'<label>Статус<select name="status">'+statusesOptions(['pending','published','hidden','archived'],p.status||'published')+'</select></label>':'<p class="muted">После отправки объявление проверит администратор. Телефон будет виден в опубликованной карточке.</p>'}<button>${admin?'Сохранить':'Отправить на модерацию'}</button></form>`;
}
function account(rows,saved,requests,user) {
  return `<div class="wrap section"><h1>Личный кабинет</h1><h2>Статистика</h2><div class="grid cols3">${[['Всего просмотров',rows.reduce((n,p)=>n+p.views,0)],['Мои объявления',rows.length],['Избранное',saved.length]].map(([label,value])=>'<article class="box"><p class="muted">'+label+'</p><p class="price">'+value+'</p></article>').join('')}</div>
  <div class="row between space"><h2>Мои объявления</h2>${btn('/submit','Добавить объявление')}</div><div class="list">${rows.map(p=>`<article class="card row between"><div><strong>${esc(p.title)}</strong><p>${esc(p.city)}, ${esc(p.address)} · ${rub(p.price)}</p><small>${statuses[p.status]}</small></div><div class="row">${p.status==='published'?btn('/properties/'+p.id,'Открыть','compact outline'):''}${btn('/submit?id='+p.id,'Редактировать','compact')}${post('/archive',{id:p.id},'В архив','compact outline')}</div></article>`).join('')||empty('Вы пока не подавали объявлений.')}</div>
  <h2>Избранное</h2><div class="grid cols2">${cards(saved,user,new Set(saved.map(p=>p.id)),'/account')||empty('Сохранённых объектов пока нет.')}</div><h2 class="space">Мои заявки на просмотр</h2><div class="list">${requests.map(r=>'<article class="box"><strong>'+esc(r.title)+'</strong> · '+statuses[r.status]+'</article>').join('')||empty('Вы пока не отправляли заявок.')}</div>${post('/logout',{},'Выйти','outline')}</div>`;
}
function adminView(properties,inquiries) {
  return `<div class="wide section"><div class="row between"><h1>Администрирование</h1><div class="row">${btn('/admin/edit','Добавить объект')}${post('/admin/logout',{},'Выйти','outline')}</div></div><h2 class="space">Объявления</h2><div class="box scroll"><table><thead><tr><th>Объект</th><th>Цена</th><th>Статус</th><th>Управление</th></tr></thead><tbody>${properties.map(p=>`<tr><td>${esc(p.title)}<br><small>${esc(p.city)}, ${esc(p.address)}</small></td><td>${rub(p.price)}</td><td>${statuses[p.status]}</td><td><div class="row">${btn('/admin/edit?id='+p.id,'Редактировать','compact outline')}${p.status!=='published'?post('/admin/status',{id:p.id,status:'published'},'Опубликовать','compact'):post('/admin/status',{id:p.id,status:'hidden'},'Скрыть','compact outline')}${p.status!=='archived'?post('/admin/status',{id:p.id,status:'archived'},'В архив','compact outline'):''}</div></td></tr>`).join('')}</tbody></table></div>
  <h2 class="space">Заявки и сообщения</h2><div class="list">${inquiries.map(r=>`<article class="box row between"><div><strong>${esc(({view:'Просмотр',consult:'Консультация',contact:'Сообщение'})[r.kind])}${r.title?' · '+esc(r.title):''}</strong><p>${esc(r.name)} · ${esc(r.phone)} ${esc(r.email)}</p><p class="break">${esc(r.message)}</p><small>${esc(r.created_at)} UTC</small></div><form class="row" method="post" action="/admin/inquiry"><input type="hidden" name="id" value="${r.id}"><label>Статус<select name="status">${statusesOptions(['new','confirmed','closed'],r.status)}</select></label><button class="compact">Сохранить</button></form></article>`).join('')||empty('Заявок пока нет.')}</div></div>`;
}
const columns = ['title','city','address','kind','price','rooms','area','floor','condition','amenities','description','phone','photo'];
const redirect = (location,cookie) => new Response(null,{status:303,headers:{Location:location,'Cache-Control':'no-store',...(cookie?{'Set-Cookie':cookie}:{})}});
const messages = {sent:'Заявка отправлена.',submitted:'Объявление отправлено на модерацию.',saved:'Изменения сохранены.',invalid:'Проверьте обязательные поля и формат данных.',login:'Пароль администратора не подошёл.',credentials:'Проверьте email и пароль. Пароль должен содержать от 12 до 128 символов.',register:'Проверьте данные или войдите в уже созданный аккаунт.'};
const txt = (form,key,limit) => String(form.get(key)||'').trim().slice(0,limit);
function sql(db) {
  const statement=(query,...params)=>db.prepare(query).bind(...params);
  return {statement,all:async (...args)=>(await statement(...args).all()).results,first:(...args)=>statement(...args).first(),run:(...args)=>statement(...args).run()};
}
async function seed(db,s) {
  if(await s.first("SELECT key FROM app_meta WHERE key='demo-v1'")) return;
  const samples = [
    ['Двухкомнатная квартира в Москве','Москва','ул. Лесная, 15','Квартира',10850000,2,58,'5/9','С ремонтом','Балкон, С мебелью, Лифт','Светлая квартира с отдельной кухней. Рядом остановка, магазины и сквер.'],
    ['Семейная квартира в Казани','Казань','ул. Чистопольская, 21','Квартира',9200000,3,76,'7/12','С ремонтом','Парковка, Лифт','Три комнаты и просторная кухня. Во дворе детская площадка.'],
    ['Дом с участком в Истре','Истра','ул. Садовая, 8','Дом',16500000,4,142,'2','С ремонтом','Парковка','Двухэтажный дом с участком и террасой. Подъезд к дому круглый год.'],
    ['Однокомнатная квартира в Москве','Москва','ул. Академика Королёва, 12','Квартира',8450000,1,36,'3/9','Без ремонта','Лифт','Однокомнатная квартира со свободной планировкой и окнами во двор.']
  ];
  await db.batch([
    ...samples.map((sample,i)=>s.statement('INSERT OR IGNORE INTO properties (id,'+columns.join(',')+',status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',i+1,...sample,'+7 (495) 123-45-67','','published')),
    s.statement("INSERT OR IGNORE INTO app_meta (key) VALUES ('demo-v1')")
  ]);
}
function filters(q) {
  const conditions=["status='published'"];
  const params=[];
  const add=(expression,value)=>{conditions.push(expression);params.push(value);};
  const city=q.get('city')?.trim().toLocaleLowerCase('ru-RU');
  if(kinds.includes(q.get('kind'))) add('kind=?',q.get('kind'));
  for(const [key,expr] of [['min','price>=?'],['max','price<=?'],['areaMin','area>=?'],['areaMax','area<=?']]) {
    const val=q.get(key);
    if(val && Number.isFinite(Number(val)) && Number(val)>=0) add(expr,Number(val));
  }
  if(['1','2','3','4'].includes(q.get('rooms'))) add(q.get('rooms')==='4'?'rooms>=?':'rooms=?',Number(q.get('rooms')));
  if(['С ремонтом','Без ремонта'].includes(q.get('condition'))) add('condition=?',q.get('condition'));
  for(const name of new Set(q.getAll('amenity'))) if(amenities.includes(name)) add('instr(amenities,?)>0',name);
  const orders = new Map([['price','price ASC, id DESC'],['expensive','price DESC, id DESC'],['new','id DESC']]);
  const order=orders.get(q.get('sort'))||'views DESC, id ASC';
  return {query:'SELECT * FROM properties WHERE '+conditions.join(' AND ')+' ORDER BY '+order,params,city};
}
function readProperty(form) {
  const data = Object.fromEntries(columns.map(key=>[key,txt(form,key,150)]));
  data.description=txt(form,'description',3000);
  data.phone=txt(form,'phone',40);
  data.photo=txt(form,'photo',500);
  data.floor=txt(form,'floor',30);
  data.amenities=amenities.filter(a=>form.getAll('amenity').includes(a)).join(', ');
  for(const key of ['price','rooms','area']) {
    if(!data[key]) return null;
    data[key]=Number(data[key]);
  }
  if(!data.title||!data.city||!data.address||!data.description||!kinds.includes(data.kind)||!['С ремонтом','Без ремонта'].includes(data.condition)) return null;
  if(!Number.isSafeInteger(data.price)||data.price<1||data.price>999999999999||!Number.isInteger(data.rooms)||data.rooms<0||data.rooms>50||!Number.isFinite(data.area)||data.area<0.1||data.area>100000||!validPhone(data.phone)) return null;
  if(data.photo) {
    try {
      const url=new URL(data.photo);
      if(url.protocol!=='https:'||url.username||url.password) return null;
    } catch { return null; }
  }
  return columns.map(key=>data[key]);
}
const validPhone = phone => /^[+\d().\s-]+$/.test(phone) && phone.replace(/\D/g,'').length>=7;
const isId = id => Number.isSafeInteger(id)&&id>0;
const errorPage = (status,label,user) => {
  const result=page(label,'<section class="wrap section"><h1>'+label+'</h1>'+btn('/','На главную')+'</section>',user);
  return new Response(result.body,{status,headers:result.headers});
};
async function handle(req,env) {
  const url=new URL(req.url), path=url.pathname, q=url.searchParams;
  if(path==='/style.css') return new Response(css,{headers:{'Content-Type':'text/css; charset=utf-8','Cache-Control':'public, max-age=3600'}});
  const file=path.match(/^\/assets\/([a-f\d]+\.(svg|png))$/);
  if(file&&Object.hasOwn(assets,file[1])) return new Response(Uint8Array.from(atob(assets[file[1]]),c=>c.charCodeAt(0)),{headers:{'Content-Type':file[2]==='svg'?'image/svg+xml':'image/png','Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff'}});
  if(req.method!=='GET'&&req.method!=='POST') return new Response(null,{status:405,headers:{Allow:'GET, POST'}});
  if(req.method==='POST' && req.headers.get('origin')!==url.origin) return errorPage(403,'Действие запрещено','');
  const s=sql(env.DB);
  await seed(env.DB,s);
  const session=await getUserSession(s,req);
  const user=session?.id || '';
  const note=Object.hasOwn(messages,q.get('note'))?messages[q.get('note')]:'';
  const show=(label,html)=>page(label,html,user,note);
  const adminRoute=path==='/admin'||path.startsWith('/admin/');
  const token=adminRoute ? readToken(req,'realty_admin') : '';
  const tokenHash=/^[a-f\d-]{36}$/.test(token) ? await hash(token) : '';
  const admin=tokenHash&&await s.first('SELECT 1 FROM admin_sessions WHERE token_hash=? AND expires>?',tokenHash,Date.now());
  if(req.method==='POST') {
    if(!(req.headers.get('content-type')||'').startsWith('application/x-www-form-urlencoded')) return errorPage(415,'Неподдерживаемый формат',user);
    const reader=req.body?.getReader();
    const decoder=new TextDecoder();
    let body='', size=0;
    while(reader) {
      const {done,value}=await reader.read();
      if(done) break;
      size+=value.byteLength;
      if(size>24000){await reader.cancel();return errorPage(413,'Форма слишком большая',user);}
      body+=decoder.decode(value,{stream:true});
    }
    const form=new URLSearchParams(body+decoder.decode());
    const id=Number(form.get('id'));
    if(path==='/login'||path==='/register') {
      const registering=path==='/register';
      const next=returnTo(form.get('next'),'/account');
      const errorLocation=path+'?next='+encodeURIComponent(next)+'&note=';
      if(!env.PASSWORD_PEPPER) return errorPage(503,'Вход временно недоступен',user);
      if(!await allowAuthAttempt(env.DB,s,req,path,registering?8:20)) return errorPage(429,'Слишком много попыток. Повторите через 10 минут.',user);
      const credentials=readCredentials(form);
      if(!credentials) return redirect(errorLocation+'credentials');
      const userId=registering ? await register(s,credentials,env.PASSWORD_PEPPER) : await verifyCredentials(s,credentials,env.PASSWORD_PEPPER);
      if(!userId) return redirect(errorLocation+(registering?'register':'credentials'));
      return redirect(next,await startUserSession(env.DB,s,req,userId,session));
    }
    if(path==='/logout') {
      if(session) await s.run('DELETE FROM user_sessions WHERE token_hash=?',session.tokenHash);
      return redirect('/',cookie(req,'realty_session','','/',0));
    }
    if(path==='/admin/login') {
      if(!await allowAuthAttempt(env.DB,s,req,path,12)) return errorPage(429,'Слишком много попыток. Повторите через 10 минут.',user);
      if(!env.ADMIN_PASSWORD || !sameHash(await hash(txt(form,'password',200)),await hash(env.ADMIN_PASSWORD))) return redirect('/admin?note=login');
      const key=crypto.randomUUID();
      await env.DB.batch([s.statement('DELETE FROM admin_sessions WHERE expires<=?',Date.now()),s.statement('INSERT INTO admin_sessions VALUES (?,?)',await hash(key),Date.now()+28800000)]);
      return redirect('/admin',cookie(req,'realty_admin',key,'/admin',28800));
    }
    if(adminRoute) {
      if(!admin) return errorPage(403,'Требуется вход администратора',user);
      if(path==='/admin/logout') {
        await s.run('DELETE FROM admin_sessions WHERE token_hash=?',tokenHash);
        return redirect('/admin',cookie(req,'realty_admin','','/admin',0));
      }
      const status=txt(form,'status',15);
      if(path==='/admin/status' && isId(id) && ['pending','published','hidden','archived'].includes(status)) await s.run('UPDATE properties SET status=? WHERE id=?',status,id);
      else if(path==='/admin/inquiry' && isId(id) && ['new','confirmed','closed'].includes(status)) await s.run('UPDATE inquiries SET status=? WHERE id=?',status,id);
      else if(path==='/admin/property') {
        const values=readProperty(form);
        if(!values||!['pending','published','hidden','archived'].includes(status)) return redirect('/admin/edit'+(isId(id)?'?id='+id+'&':'?')+'note=invalid');
        if(isId(id)) await s.run('UPDATE properties SET '+columns.map(k=>k+'=?').join(',')+',status=? WHERE id=?',...values,status,id);
        else await s.run('INSERT INTO properties ('+columns.join(',')+',status) VALUES ('+Array(columns.length+1).fill('?').join(',')+')',...values,status);
      } else return errorPage(400,'Неверное действие',user);
      return redirect('/admin?note=saved');
    }
    if(path==='/inquiries') {
      const kind=txt(form,'kind',10),name=txt(form,'name',100),phone=txt(form,'phone',40),email=txt(form,'email',150),message=txt(form,'message',1500);
      if(!['contact','view','consult'].includes(kind)) return errorPage(400,'Неверный вид заявки',user);
      if(kind==='view'&&(!isId(id)||!await s.first("SELECT id FROM properties WHERE id=? AND status='published'",id))) return errorPage(404,'Объект не найден',user);
      const back=kind==='view'?'/properties/'+id:kind==='contact'?'/contacts':'/';
      if(!name||!validPhone(phone)||(kind!=='consult'&&!/^\S+@[^\s@]+\.[^\s@]+$/.test(email))||(kind==='contact'&&!message)) return redirect(back+'?note=invalid');
      if(kind==='view') {
        const inserted=await s.run("INSERT INTO inquiries(property_id,user_id,kind,name,phone,email,message) SELECT id,?,?,?,?,?,? FROM properties WHERE id=? AND status='published'",user||null,kind,name,phone,email,message,id);
        if(!inserted.meta.changes) return errorPage(404,'Объект не найден',user);
      } else await s.run('INSERT INTO inquiries(property_id,user_id,kind,name,phone,email,message) VALUES (NULL,?,?,?,?,?,?)',user||null,kind,name,phone,email,message);
      return redirect(back+'?note=sent');
    }
    if(!user) return errorPage(401,'Войдите в личный кабинет',user);
    if(path==='/favorites'&&isId(id)) {
      if(form.get('action')==='remove') await s.run('DELETE FROM favorites WHERE user_id=? AND property_id=?',user,id);
      else if(form.get('action')==='add') await s.run("INSERT OR IGNORE INTO favorites SELECT ?,id FROM properties WHERE id=? AND status='published'",user,id);
      return redirect(returnTo(form.get('back'),'/catalog'));
    }
    if(path==='/archive'&&isId(id)) {
      const updated=await s.run("UPDATE properties SET status='archived' WHERE id=? AND owner=?",id,user);
      return updated.meta.changes?redirect('/account?note=saved'):errorPage(404,'Объявление не найдено',user);
    }
    if(path==='/submit') {
      const values=readProperty(form);
      if(!values) return redirect('/submit'+(isId(id)?'?id='+id+'&':'?')+'note=invalid');
      if(isId(id)) {
        const updated=await s.run('UPDATE properties SET '+columns.map(k=>k+'=?').join(',')+",status='pending' WHERE id=? AND owner=?",...values,id,user);
        if(!updated.meta.changes) return errorPage(404,'Объявление не найдено',user);
      } else await s.run('INSERT INTO properties (owner,'+columns.join(',')+',status) VALUES ('+Array(columns.length+2).fill('?').join(',')+')',user,...values,'pending');
      return redirect('/account?note=submitted');
    }
    return errorPage(404,'Страница не найдена',user);
  }
  if(adminRoute) {
    if(!admin) return show('Вход администратора','<section class="narrow section"><div class="box"><h1>Вход администратора</h1><form method="post" action="/admin/login" class="stack">'+field('password','Пароль','','password','required autocomplete="current-password" maxlength="200"')+'<button>Войти</button></form></div></section>');
    if(path==='/admin/edit') {
      const id=Number(q.get('id'));
      const p=id?await s.first('SELECT * FROM properties WHERE id=?',id):{};
      if(!p) return errorPage(404,'Объект не найден',user);
      return show('Редактирование','<section class="narrow section"><div class="box"><h1>'+(id?'Редактировать объект':'Добавить объект')+'</h1>'+propertyForm(p,true)+'</div></section>');
    }
    if(path==='/admin') return show('Администрирование',adminView(await s.all('SELECT * FROM properties ORDER BY id DESC'),await s.all('SELECT i.*,p.title FROM inquiries i LEFT JOIN properties p ON p.id=i.property_id ORDER BY i.id DESC')));
    return errorPage(404,'Страница не найдена',user);
  }
  if(path==='/contacts') return show('Контакты',contacts());
  if(path==='/login'||path==='/register') {
    const next=returnTo(q.get('next'),'/account');
    if(user) return redirect(next);
    return show(path==='/register'?'Регистрация':'Вход',accountForm(path==='/register',next));
  }
  if(path==='/account'||path==='/submit') {
    if(!user) return redirect(signin(returnTo(path+url.search,path)));
    if(path==='/submit') {
      const id=Number(q.get('id'));
      const p=id?await s.first('SELECT * FROM properties WHERE id=? AND owner=?',id,user):{};
      if(!p) return errorPage(404,'Объявление не найдено',user);
      return show('Подача объявления','<section class="narrow section"><div class="box"><h1>'+(id?'Редактировать объявление':'Подать объявление')+'</h1>'+propertyForm(p)+'</div></section>');
    }
    const [mine,saved,requests]=await Promise.all([s.all('SELECT * FROM properties WHERE owner=? ORDER BY id DESC',user),s.all("SELECT p.* FROM favorites f JOIN properties p ON p.id=f.property_id WHERE f.user_id=? AND p.status='published' ORDER BY p.id DESC",user),s.all('SELECT i.status,p.title FROM inquiries i JOIN properties p ON p.id=i.property_id WHERE i.user_id=? ORDER BY i.id DESC',user)]);
    return show('Личный кабинет',account(mine,saved,requests,user));
  }
  const ids=new Set(user?(await s.all('SELECT property_id FROM favorites WHERE user_id=?',user)).map(p=>p.property_id):[]);
  if(path==='/') return show('Главная',home(await s.all("SELECT * FROM properties WHERE status='published' ORDER BY views DESC,id LIMIT 3"),user,ids));
  if(path==='/catalog') {
    const {query,params,city}=filters(q);
    const rows=(await s.all(query,...params)).filter(p=>!city||p.city.toLocaleLowerCase('ru-RU').includes(city));
    return show('Каталог',filterPanel(q,rows.length)+'<p class="muted">По вашим параметрам</p><div class="grid cols2">'+(cards(rows,user,ids,path+url.search)||empty('Объекты по выбранным параметрам не найдены.'))+'</div></section></div>');
  }
  const match=path.match(/^\/properties\/(\d+)$/);
  if(match&&isId(Number(match[1]))) {
    const p=await s.first("UPDATE properties SET views=views+1 WHERE id=? AND status='published' RETURNING *",Number(match[1]));
    if(p) return show(p.title,detail(p,user,ids,session?.email || ''));
    return errorPage(404,'Объект не найден',user);
  }
  return errorPage(404,'Страница не найдена',user);
}
export default {async fetch(req,env) {
  try { return await handle(req,env); }
  catch(error) {
    console.error(error);
    return errorPage(500,'Сервис временно недоступен','');
  }
}};
