import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import app from './dist/server/index.js';

test('publication, favorites, viewing requests and permissions', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync('drizzle/0000_initial.sql','utf8'));
  db.exec(readFileSync('drizzle/0001_accounts.sql','utf8'));
  const prepare = query => ({bind: (...values) => {
    const statement=db.prepare(query);
    return {
      all: async () => ({results:statement.all(...values)}),
      first: async () => statement.get(...values),
      run: async () => query.includes('RETURNING') ? {results:statement.all(...values)} : {meta:statement.run(...values)}
    };
  }});
  const env={DB:{prepare,batch:async statements=>Promise.all(statements.map(s=>s.run()))},ADMIN_PASSWORD:'test-only-password',PASSWORD_PEPPER:'test-only-pepper'};
  const origin='https://realty.test';
  const call=(path,{form,cookie,requestOrigin=origin}={})=>app.fetch(new Request(origin+path,{
    method:form?'POST':'GET',body:form?new URLSearchParams(form):undefined,
    headers:{...(cookie?{cookie}:{}),...(form?{origin:requestOrigin}:{})}
  }),env);
  for (const path of ['/','/catalog','/properties/1','/contacts','/login','/register','/admin','/style.css','/assets/e40f6.png']) assert.equal((await call(path)).status,200,path);
  assert.match(await (await call('/catalog?city=мОсКвА&max=9000000')).text(),/Найдено объектов: 1/);
  assert.equal((await call('/account')).headers.get('location'),'/login?next=%2Faccount');
  assert.equal((await call('/submit?id=5')).headers.get('location'),'/login?next=%2Fsubmit%3Fid%3D5');
  const password='test user password 123';
  const cookieOf = response => response.headers.get('set-cookie').split(';')[0];
  const ownerRegistration=await call('/register',{form:{email:'Owner@Example.com',password,next:'/submit'}});
  assert.equal(ownerRegistration.headers.get('location'),'/submit');
  assert.match(ownerRegistration.headers.get('set-cookie'),/HttpOnly; SameSite=Lax; Secure/);
  const ownerCookie=cookieOf(ownerRegistration);
  const storedUser=db.prepare('SELECT * FROM users WHERE email=?').get('owner@example.com');
  assert.match(storedUser.password_hash,/^[a-f0-9]{64}$/);
  assert.match(storedUser.password_salt,/^[a-f0-9]{32}$/);
  const duplicate=await call('/register',{form:{email:'OWNER@example.com',password}});
  assert.equal(duplicate.headers.get('set-cookie'),null);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users').get().n,1);
  const failedLogin=await call('/login',{form:{email:'owner@example.com',password:'wrong password 123'}});
  assert.equal(failedLogin.headers.get('set-cookie'),null);
  const buyerRegistration=await call('/register',{form:{email:'buyer@example.com',password,next:'//foreign.test'}});
  assert.equal(buyerRegistration.headers.get('location'),'/account');
  const buyerCookie=cookieOf(buyerRegistration);
  const property={title:'Проверочный объект',city:'Тула',address:'ул. Лесная, 18',kind:'Дом',price:'7000000',rooms:'3',area:'80.5',floor:'1',condition:'С ремонтом',description:'Проверка подачи объявления',phone:'+7 900 000-00-00'};
  assert.equal((await call('/submit',{form:property})).status,401);
  assert.equal((await call('/submit',{cookie:ownerCookie,form:property})).headers.get('location'),'/account?note=submitted');
  const listing=db.prepare('SELECT id FROM properties WHERE title=?').get(property.title).id;
  assert.equal((await call('/properties/'+listing)).status,404);
  assert.equal((await call('/submit',{cookie:buyerCookie,form:{...property,id:listing}})).status,404);
  assert.equal((await call('/admin/status',{form:{id:listing,status:'published'}})).status,403);
  const login=await call('/admin/login',{form:{password:env.ADMIN_PASSWORD}});
  const cookie=login.headers.get('set-cookie').split(';')[0];
  assert.equal((await call('/admin/status',{cookie,form:{id:listing,status:'published'},requestOrigin:'https://foreign.test'})).status,403);
  assert.equal((await call('/admin/status',{cookie,form:{id:listing,status:'published'}})).status,303);
  assert.match(await (await call('/catalog?city=Тула')).text(),/Проверочный объект/);
  assert.equal((await call('/favorites',{cookie:buyerCookie,form:{id:listing,action:'add',back:'/catalog'}})).status,303);
  assert.match(await (await call('/account',{cookie:buyerCookie})).text(),/Проверочный объект/);
  assert.equal((await call('/inquiries',{cookie:buyerCookie,form:{id:listing,kind:'view',name:'Тест',phone:'+7 900 000-00-00',email:'test@example.com'}})).status,303);
  const inquiry=db.prepare('SELECT id FROM inquiries WHERE property_id=?').get(listing).id;
  assert.equal((await call('/admin/inquiry',{cookie,form:{id:inquiry,status:'confirmed'}})).status,303);
  assert.match(await (await call('/account',{cookie:buyerCookie})).text(),/Подтверждена/);
  assert.equal((await call('/admin/status',{cookie,form:{id:listing,status:'hidden'}})).status,303);
  assert.equal((await call('/properties/'+listing)).status,404);
  assert.equal((await call('/admin/logout',{cookie,form:{}})).status,303);
  assert.equal((await call('/admin/status',{cookie,form:{id:listing,status:'published'}})).status,403);
  assert.equal((await call('/logout',{cookie:buyerCookie,form:{}})).status,303);
  assert.equal((await call('/account',{cookie:buyerCookie})).status,303);
  const newLogin=await call('/login',{form:{email:'BUYER@example.com',password}});
  assert.match(await (await call('/account',{cookie:cookieOf(newLogin)})).text(),/Подтверждена/);
  db.close();
});
