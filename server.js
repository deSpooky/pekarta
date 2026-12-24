const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const db = new sqlite3.Database(path.join(__dirname, 'database.db'));
app.use((req,res,next)=>{
  const origin=req.headers.origin;
  res.setHeader('Access-Control-Allow-Origin',origin||'*');
  if(origin) res.setHeader('Vary','Origin');
  res.setHeader('Access-Control-Allow-Credentials','true');
  res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers','Content-Type');
  if(req.method==='OPTIONS') return res.sendStatus(204);
  next();
});
app.use(express.urlencoded({extended:true}));
app.use(express.json());
app.use('/leaflet',express.static(path.join(__dirname,'node_modules/leaflet/dist')));
app.use('/routing',express.static(path.join(__dirname,'node_modules/leaflet-routing-machine/dist')));
app.use('/assets',express.static(path.join(__dirname,'assets')));

function getCookie(req,name){
  const raw=req.headers.cookie;
  if(!raw) return null;
  const item=raw.split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='));
  return item?decodeURIComponent(item.slice(name.length+1)):null;
}
function validTableName(value){return /^menu_[a-zа-яё0-9_]+$/i.test(String(value||''));}
function requireBakeryAuth(req,res,next){
  const bakeryId=getCookie(req,'bakery_id');
  if(!bakeryId) return res.status(401).json({ok:false,error:'Требуется вход администратора пекарни.'});
  db.get('SELECT * FROM bakeries WHERE id=?',[bakeryId],(err,bakery)=>{
    if(err||!bakery) return res.status(401).json({ok:false,error:'Сессия администратора не найдена.'});
    req.bakery=bakery;next();
  });
}
const run=(sql,args=[])=>new Promise((resolve,reject)=>db.all(sql,args,(e,r)=>e?reject(e):resolve(r)));

const bakeryPhotoPool = [
  '/assets/business-game/bakery-interior-square.jpg',
  '/assets/business-game/bakery-display-tall.jpg',
  '/assets/business-game/bakery-interior-tall.jpg'
];
const bakeryPdfImages = {
  1:'/assets/business-game/bakery-interior-square.jpg',
  2:'/assets/business-game/bakery-display-tall.jpg',
  3:'/assets/business-game/bakery-interior-tall.jpg',
  4:'/assets/business-game/bakery-display-tall.jpg',
  5:'/assets/business-game/bakery-interior-square.jpg',
  6:'/assets/business-game/bakery-interior-tall.jpg',
  7:'/assets/business-game/bakery-display-tall.jpg',
  8:'/assets/business-game/bakery-interior-square.jpg',
  9:'/assets/business-game/bakery-interior-tall.jpg',
  10:'/assets/business-game/bakery-display-tall.jpg'
};
function bakeryImage(id){
  return bakeryPdfImages[id] || bakeryPhotoPool[Math.abs(Number(id)||0)%bakeryPhotoPool.length];
}
function pdfProductImage(name){
  const n=String(name||'').toLowerCase();
  if(/оверсайз.*киндер|киндер.*буэно/.test(n)) return '/assets/business-game/humbl-kinder-bueno.jpg';
  if(/пончик|донат/.test(n)) return '/assets/business-game/donut.jpg';
  if(/круас/.test(n)) return '/assets/business-game/croissant-clean.jpg';
  if(/эклер/.test(n)) return '/assets/business-game/eclair.jpg';
  if(/чебурек/.test(n)) return '/assets/business-game/cheburek.jpg';
  if(/кекс/.test(n)) return '/assets/business-game/keks.jpg';
  if(/печень|кантуччи|сочень|кукис/.test(n)) return '/assets/business-game/cookies.jpg';
  if(/хлеб|багет|фокач|чиабат/.test(n)) return '/assets/business-game/bread.jpg';
  if(/пирожок|пирог|курник|самса|калитк|конверт|треугольник/.test(n)) return '/assets/business-game/pirozhki.jpg';
  if(/торт|чизкейк|сметанник|наполеон|медовик|красный бархат|ле сантье|оттонель|полено/.test(n)) return '/assets/business-game/cake.jpg';
  if(/пирожн|канеле|картошк|буше|вупи|лукошк|лимонный рулет/.test(n)) return '/assets/business-game/pastry-dessert.jpg';
  if(/слойк|дениш|вензель|улитк|плундер|турнель|розан|пекан|косичк|хачапури|булоч|рулет/.test(n)) return '/assets/business-game/puff-pastry.jpg';
  return '/assets/business-game/pastry-assortment.jpg';
}
function localProductInfo(name){
  return {image_url:pdfProductImage(name),source:'Локальные изображения макета Figma / PDF'};
}

app.get('/',(req,res)=>res.send('Пекарта API работает'));
app.get('/api/bakeries',async(req,res)=>{
  try{
    const rows=await run('SELECT id,name,address,lat,lng FROM bakeries ORDER BY id');
    const enriched=rows.map(b=>({...b,image_url:bakeryImage(b.id),image_source:'Локальные изображения макета Figma / PDF'}));
    res.json(enriched);
  }catch(e){res.status(500).json({ok:false,error:e.message});}
});
app.get('/api/pastries',async(req,res)=>{
  try{
    const bakeries=await run('SELECT id,name,address,table_name FROM bakeries ORDER BY id');
    const types=await run('SELECT id,name FROM pastry_types ORDER BY name');
    const all=await Promise.all(bakeries.filter(b=>validTableName(b.table_name)).map(async b=>{
      const rows=await run(`SELECT m.id,m.name,m.type_id,m.price,m.quantity,m.updated_at,t.name AS type_name FROM "${b.table_name}" m JOIN pastry_types t ON t.id=m.type_id ORDER BY m.name`);
      return rows.map(x=>({id:`${b.id}-${x.id}`,menu_item_id:x.id,bakery_id:b.id,bakery_name:b.name,address:b.address,name:x.name,type_id:x.type_id,type_name:x.type_name,price:x.price,quantity:x.quantity,updated_at:x.updated_at}));
    }));
    res.json({types,items:all.flat()});
  }catch(e){res.status(500).json({ok:false,error:e.message});}
});
app.get('/api/products/:bakeryId/:itemId/info',async(req,res)=>{
  try{
    const bId=Number(req.params.bakeryId),itemId=Number(req.params.itemId);
    const bakery=(await run('SELECT table_name FROM bakeries WHERE id=?',[bId]))[0];
    if(!bakery||!validTableName(bakery.table_name)) return res.status(404).json({error:'Пекарня не найдена'});
    const item=(await run(`SELECT name FROM "${bakery.table_name}" WHERE id=?`,[itemId]))[0];
    if(!item) return res.status(404).json({error:'Товар не найден'});
    res.json(localProductInfo(item.name));
  }catch(e){res.status(500).json({error:'Не удалось получить сведения о товаре'});}
});
app.get('/api/map/search',async(req,res)=>{
  try{
    const q=String(req.query.q||'').trim().toLowerCase();
    const bakeries=await run('SELECT id,name,address,lat,lng,table_name FROM bakeries WHERE lat IS NOT NULL AND lng IS NOT NULL ORDER BY id');
    const result=[];
    for(const b of bakeries){
      const rows=await run(`SELECT m.name,m.price,m.quantity,m.updated_at,t.name AS type_name FROM "${b.table_name}" m JOIN pastry_types t ON m.type_id=t.id WHERE m.quantity>0`,[]);
      const matched=rows.filter(x=>!q||b.name.toLowerCase().includes(q)||x.name.toLowerCase().includes(q)||x.type_name.toLowerCase().includes(q));
      if(!q||matched.length) result.push({id:b.id,name:b.name,address:b.address,lat:b.lat,lng:b.lng,items:matched});
    }
    res.json(result);
  }catch(e){res.status(500).json({error:e.message});}
});
app.post('/api/signup',(req,res)=>{
  const {name,email,password}=req.body||{};
  if(!name||!email||!password)return res.status(400).json({ok:false,error:'Заполните все поля.'});
  db.run('INSERT INTO users(name,email,password) VALUES(?,?,?)',[String(name).trim(),String(email).trim(),String(password)],function(err){
    if(err)return res.status(String(err.message).includes('UNIQUE')?409:500).json({ok:false,error:String(err.message).includes('UNIQUE')?'Пользователь с таким именем уже существует.':'Ошибка регистрации.'});
    res.status(201).json({ok:true,id:this.lastID});
  });
});
app.post('/api/login',(req,res)=>{
  const {email,password}=req.body||{};
  if(!email||!password)return res.status(400).json({ok:false,error:'Введите email и пароль.'});
  db.get('SELECT id,name,address,table_name FROM bakeries WHERE admin_email=? AND admin_password=?',[String(email).trim(),String(password)],(err,bakery)=>{
    if(err)return res.status(500).json({ok:false,error:err.message});
    if(bakery){res.setHeader('Set-Cookie',`bakery_id=${bakery.id}; Path=/; HttpOnly; SameSite=Lax`);return res.json({ok:true,role:'bakery_admin',bakery:{id:bakery.id,name:bakery.name,address:bakery.address}});}
    db.get('SELECT id,name,email FROM users WHERE email=? AND password=?',[String(email).trim(),String(password)],(e,user)=>{
      if(e)return res.status(500).json({ok:false,error:e.message});
      if(!user)return res.status(401).json({ok:false,error:'Неверный email или пароль.'});
      res.json({ok:true,role:'user',user});
    });
  });
});
app.get('/api/admin/data',requireBakeryAuth,(req,res)=>{
  const table=req.bakery.table_name;if(!validTableName(table))return res.status(500).json({error:'Некорректная таблица меню.'});
  db.all('SELECT * FROM pastry_types',[],(err,types)=>{
    if(err)return res.status(500).json({error:err.message});
    db.all(`SELECT m.id,m.name,m.type_id,m.price,m.quantity,m.updated_at,t.name AS type_name FROM "${table}" m JOIN pastry_types t ON m.type_id=t.id ORDER BY m.id DESC`,[],(e,items)=>{
      if(e)return res.status(500).json({error:e.message});
      res.json({bakery:{name:req.bakery.name,address:req.bakery.address},types,items});
    });
  });
});
app.post('/api/admin/items',requireBakeryAuth,(req,res)=>{
  const {name,type_id,price,updated_at}=req.body||{},table=req.bakery.table_name;
  if(!validTableName(table))return res.status(500).json({error:'Некорректная таблица меню.'});
  if(!name||!type_id)return res.status(400).json({error:'Заполните все поля'});
  const itemPrice=Number(price)||0;
  db.run(`INSERT INTO "${table}"(name,type_id,price,quantity,updated_at) VALUES(?,?,?,0,?)`,[String(name).trim(),type_id,itemPrice,updated_at||new Date().toTimeString().slice(0,5)],function(err){
    if(err)return res.status(400).json({error:'Такая позиция уже есть в меню'});
    res.json({success:true,id:this.lastID});
  });
});
app.post('/api/admin/items/:id/update',requireBakeryAuth,(req,res)=>{
  const table=req.bakery.table_name,quantity=Number(req.body.quantity),updated_at=req.body.updated_at;
  if(!validTableName(table))return res.status(500).json({error:'Некорректная таблица меню.'});
  if(!Number.isInteger(quantity)||quantity<0||quantity>10)return res.status(400).json({error:'Количество должно быть от 0 до 10'});
  if(!updated_at||!/^\d{2}:\d{2}$/.test(updated_at))return res.status(400).json({error:'Укажите корректное время в формате ЧЧ:ММ'});
  db.run(`UPDATE "${table}" SET quantity=?,updated_at=? WHERE id=?`,[quantity,updated_at,req.params.id],function(err){
    if(err)return res.status(500).json({error:err.message});
    if(!this.changes)return res.status(404).json({error:'Позиция не найдена.'});
    res.json({success:true});
  });
});
app.get('/map',(req,res)=>res.sendFile(path.join(__dirname,'map.html')));
app.get('/logout',(req,res)=>{res.setHeader('Set-Cookie','bakery_id=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax');res.redirect('/login');});
app.get('/admin',requireBakeryAuth,(req,res)=>res.sendFile(path.join(__dirname,'admin.html')));
app.get('/signup',(req,res)=>res.sendFile(path.join(__dirname,'signup.html')));
app.get('/login',(req,res)=>res.sendFile(path.join(__dirname,'login.html')));
app.listen(PORT,()=>console.log(`Pekarta backend: http://localhost:${PORT}`));
