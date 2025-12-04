const express = require('express')
const cors = require('cors')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const db = require('./db')
const app = express()
const PORT = 4000
const JWT_SECRET = 'cyberstore-secret'
app.use(cors())
app.use(express.json())
function now(){return new Date().toISOString()}
function signToken(payload){return jwt.sign(payload, JWT_SECRET, {expiresIn:'7d'})}
// Garantir que o admin de teste sempre exista com as credenciais corretas
const adminEmail = 'testeadmin@cyberstore.com'
const adminPassword = 'testeadmin123'

function ensureAdmin() {
  return new Promise((resolve, reject) => {
    db.get('SELECT * FROM admins WHERE email=?', [adminEmail], (err, row) => {
      if (err) {
        console.error('Erro ao verificar admin:', err)
        return reject(err)
      }
      
      const adminHash = bcrypt.hashSync(adminPassword, 10)
      
      if (!row) {
        // Admin não existe, criar
        db.run('INSERT INTO admins(email,password) VALUES(?,?)', [adminEmail, adminHash], function(err) {
          if (err) {
            console.error('Erro ao criar admin:', err)
            return reject(err)
          }
          console.log('✅ Admin criado com sucesso:', adminEmail)
          resolve()
        })
      } else {
        // Admin existe, atualizar senha para garantir que está correto
        db.run('UPDATE admins SET password=? WHERE email=?', [adminHash, adminEmail], function(err) {
          if (err) {
            console.error('Erro ao atualizar admin:', err)
            return reject(err)
          }
          console.log('✅ Admin atualizado com sucesso:', adminEmail)
          resolve()
        })
      }
    })
  })
}

// Garantir que o admin seja criado/atualizado antes de iniciar o servidor
ensureAdmin().then(() => {
  app.listen(PORT, () => {
    console.log('✅ Servidor rodando em http://localhost:' + PORT)
  })
}).catch((err) => {
  console.error('❌ Erro ao configurar admin. Servidor não iniciado:', err)
  process.exit(1)
})
app.post('/api/auth/register',(req,res)=>{
  const {name,email,password}=req.body||{}
  if(!name||!email||!password||password.length<6)return res.status(400).json({error:'dados_invalidos'})
  const hash=bcrypt.hashSync(password,10)
  db.run('INSERT INTO users(name,email,password,created_at) VALUES(?,?,?,?)',[name,email,hash,now()],function(err){
    if(err)return res.status(400).json({error:'email_existente'})
    const token=signToken({email})
    res.json({token,email})
  })
})
app.post('/api/auth/login',(req,res)=>{
  const {email,password}=req.body||{}
  if(!email||!password)return res.status(400).json({error:'dados_invalidos'})
  db.get('SELECT * FROM users WHERE email=?',[email],(err,row)=>{
    if(err||!row)return res.status(401).json({error:'credenciais'})
    const ok=bcrypt.compareSync(password,row.password)
    if(!ok)return res.status(401).json({error:'credenciais'})
    const token=signToken({email})
    res.json({token,email})
  })
})
app.post('/api/admin/login',(req,res)=>{
  const {email,password}=req.body||{}
  if(!email||!password)return res.status(400).json({error:'dados_invalidos'})
  db.get('SELECT * FROM admins WHERE email=?',[email],(err,row)=>{
    if(err){
      console.error('Erro ao buscar admin:', err)
      return res.status(500).json({error:'erro_servidor'})
    }
    if(!row){
      console.log('Admin não encontrado:', email)
      return res.status(401).json({error:'credenciais'})
    }
    const ok=bcrypt.compareSync(password,row.password)
    if(!ok){
      console.log('Senha incorreta para admin:', email)
      return res.status(401).json({error:'credenciais'})
    }
    const token=signToken({admin:true,email})
    console.log('Login admin bem-sucedido:', email)
    res.json({token,email})
  })
})
app.post('/api/purchase/init',(req,res)=>{
  const {email,product,price,method}=req.body||{}
  if(!email||!product||!price||!method)return res.status(400).json({error:'dados_invalidos'})
  db.run('INSERT INTO orders(user_email,product,price,method,status,created_at) VALUES(?,?,?,?,?,?)',[email,product,price,method,'pending',now()],function(err){
    if(err)return res.status(500).json({error:'falha_ordem'})
    const orderId=this.lastID
    res.json({orderId})
  })
})
function generateKey() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  let key = ''
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      key += chars.charAt(Math.floor(Math.random() * chars.length))
    }
    if (i < 3) key += '-'
  }
  return key
}

app.post('/api/bank/confirm',(req,res)=>{
  const {orderId,success}=req.body||{}
  if(!orderId)return res.status(400).json({error:'dados_invalidos'})
  const status=success?'paid':'failed'
  
  // Primeiro, buscar informações do pedido
  db.get('SELECT * FROM orders WHERE id=?', [orderId], (err, order) => {
    if(err)return res.status(500).json({error:'falha'})
    if(!order)return res.status(404).json({error:'pedido_nao_encontrado'})
    
    // Atualizar status do pedido
    db.run('UPDATE orders SET status=? WHERE id=?',[status,orderId],function(err){
      if(err)return res.status(500).json({error:'falha'})
      
      // Se o pagamento foi aprovado e o produto é MemeSense, gerar chave
      if(status === 'paid' && order.product && order.product.toUpperCase().includes('MEMESENSE')) {
        const keyValue = generateKey()
        db.run('INSERT INTO product_keys(order_id,user_email,product,key_value,created_at) VALUES(?,?,?,?,?)',
          [orderId, order.user_email, order.product, keyValue, now()],
          function(err) {
            if(err) {
              console.error('Erro ao gerar chave:', err)
              // Não falha a confirmação se houver erro na geração da chave
            } else {
              console.log(`Chave gerada para pedido ${orderId}: ${keyValue}`)
            }
          }
        )
      }
      
      res.json({ok:true})
    })
  })
})
app.get('/api/orders',(req,res)=>{
  db.all('SELECT * FROM orders ORDER BY id DESC',[],(err,rows)=>{
    if(err)return res.status(500).json({error:'falha'})
    res.json(rows)
  })
})
app.get('/api/orders/:id',(req,res)=>{
  const id=req.params.id
  db.get('SELECT * FROM orders WHERE id=?',[id],(err,row)=>{
    if(err||!row)return res.status(404).json({error:'pedido_nao_encontrado'})
    res.json(row)
  })
})
app.put('/api/orders/:id/status',(req,res)=>{
  const id=req.params.id
  const {status}=req.body||{}
  if(!status)return res.status(400).json({error:'dados_invalidos'})
  
  // Buscar informações do pedido antes de atualizar
  db.get('SELECT * FROM orders WHERE id=?', [id], (err, order) => {
    if(err)return res.status(500).json({error:'falha'})
    if(!order)return res.status(404).json({error:'pedido_nao_encontrado'})
    
    const oldStatus = order.status
    
    db.run('UPDATE orders SET status=? WHERE id=?',[status,id],function(err){
      if(err)return res.status(500).json({error:'falha'})
      
      // Se o status mudou para 'paid' e o produto é MemeSense, gerar chave
      if(oldStatus !== 'paid' && status === 'paid' && order.product && order.product.toUpperCase().includes('MEMESENSE')) {
        // Verificar se já existe chave para este pedido
        db.get('SELECT * FROM product_keys WHERE order_id=?', [id], (err, existingKey) => {
          if(!err && !existingKey) {
            const keyValue = generateKey()
            db.run('INSERT INTO product_keys(order_id,user_email,product,key_value,created_at) VALUES(?,?,?,?,?)',
              [id, order.user_email, order.product, keyValue, now()],
              function(err) {
                if(err) {
                  console.error('Erro ao gerar chave:', err)
                } else {
                  console.log(`Chave gerada para pedido ${id}: ${keyValue}`)
                }
              }
            )
          }
        })
      }
      
      res.json({ok:true})
    })
  })
})

app.get('/api/keys',(req,res)=>{
  const token=req.headers.authorization?.replace('Bearer ','')
  if(!token)return res.status(401).json({error:'nao_autenticado'})
  
  try {
    const decoded=jwt.verify(token,JWT_SECRET)
    const email=decoded.email
    
    db.all('SELECT * FROM product_keys WHERE user_email=? ORDER BY created_at DESC',[email],(err,rows)=>{
      if(err)return res.status(500).json({error:'falha'})
      res.json(rows)
    })
  } catch(e) {
    res.status(401).json({error:'token_invalido'})
  }
})