
'use strict'

const crypto = require('node:crypto')
const path = require('node:path')
const express = require('express')
const mysql = require('mysql2/promise')
const cors = require('cors')

require('dotenv').config({
  path: path.join(__dirname, '.env')
})

const app = express()
const port = Number(process.env.PORT) || 3000
const frontendPath = path.resolve(__dirname, '..', 'frontend')

// =====================================
// CORS
// =====================================

app.use(cors({
  origin: [
    'http://127.0.0.1:5500',
    'http://localhost:5500'
  ],
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-admin-key']
}))

app.use(express.json({ limit: '10kb' }))

// =====================================
// MYSQL
// =====================================

const dbPool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: 'utf8mb4'
})

// =====================================
// SESSÕES
// =====================================

const sessions = new Map()
const newsletterSubscribers = new Set()

// =====================================
// FUNÇÕES AUXILIARES
// =====================================

function asyncHandler(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next)
  }
}

function isNonEmptyString(value, maxLength) {
  return typeof value === 'string' &&
    value.trim().length > 0 &&
    value.trim().length <= maxLength
}

function normalizeEmail(value) {
  return typeof value === 'string'
    ? value.trim().toLowerCase()
    : ''
}

function isValidEmail(value) {
  return typeof value === 'string' &&
    value.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

function isValidId(value) {
  return /^\d+$/.test(String(value)) && Number(value) > 0
}

function getBearerToken(req) {
  const authorization = req.get('authorization') || ''
  const match = authorization.match(/^Bearer\s+(\S+)$/i)

  return match ? match[1] : null
}

function createPasswordHash(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex')
}

function createSession(user) {
  const token = crypto.randomBytes(32).toString('hex')
  sessions.set(token, Number(user.id))

  return token
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email
  }
}

// =====================================
// AUTENTICAÇÃO DE USUÁRIO
// =====================================

async function getSessionUser(req) {
  const token = getBearerToken(req)
  const userId = token && sessions.get(token)

  if (!userId) return null

  const [rows] = await dbPool.execute(
    `SELECT id, nome AS name, email
     FROM usuarios
     WHERE id = ?
     LIMIT 1`,
    [userId]
  )

  if (rows.length === 0) {
    sessions.delete(token)
    return null
  }

  return rows[0]
}

const requireSession = asyncHandler(async (req, res, next) => {
  const user = await getSessionUser(req)

  if (!user) {
    return res.status(401).json({
      error: 'Entre na sua conta para continuar.'
    })
  }

  req.user = user
  next()
})

// =====================================
// AUTENTICAÇÃO ADMINISTRATIVA
// =====================================

function requireAdmin(req, res, next) {
  const adminKey = process.env.ADMIN_API_KEY
  const providedKey = req.get('x-admin-key')

  if (!adminKey || !providedKey) {
    return res.status(403).json({
      error: 'Acesso administrativo não autorizado.'
    })
  }

  const expected = Buffer.from(adminKey)
  const received = Buffer.from(providedKey)

  if (
    expected.length !== received.length ||
    !crypto.timingSafeEqual(expected, received)
  ) {
    return res.status(403).json({
      error: 'Acesso administrativo não autorizado.'
    })
  }

  next()
}

// =====================================
// VALIDAÇÃO DE AGENDAMENTOS
// =====================================

function validateAppointment(body) {
  const requiredFields = [
    ['owner', 120],
    ['phone', 40],
    ['pet', 80],
    ['species', 60],
    ['service', 100],
    ['period', 40]
  ]

  for (const [field, maxLength] of requiredFields) {
    if (!isNonEmptyString(body[field], maxLength)) {
      return `Confira o campo ${field}.`
    }
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date || '')) {
    return 'Informe uma data válida para a consulta.'
  }

  const date = new Date(`${body.date}T00:00:00.000Z`)

  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== body.date
  ) {
    return 'Informe uma data válida para a consulta.'
  }

  if (body.date < new Date().toISOString().slice(0, 10)) {
    return 'A data da consulta não pode estar no passado.'
  }

  if (
    body.location !== undefined &&
    body.location !== '' &&
    !isNonEmptyString(body.location, 160)
  ) {
    return 'Confira a localidade informada.'
  }

  if (body.notes !== undefined && typeof body.notes !== 'string') {
    return 'Confira as observações informadas.'
  }

  if (typeof body.notes === 'string' && body.notes.length > 1000) {
    return 'As observações devem ter no máximo 1000 caracteres.'
  }

  return null
}

function formatAppointment(body) {
  return {
    owner: body.owner.trim(),
    phone: body.phone.trim(),
    pet: body.pet.trim(),
    species: body.species.trim(),
    service: body.service.trim(),
    date: body.date,
    period: body.period.trim(),
    location: typeof body.location === 'string'
      ? body.location.trim()
      : '',
    notes: typeof body.notes === 'string'
      ? body.notes.trim()
      : ''
  }
}

const appointmentSelect = `
  SELECT
    id,
    tutor AS owner,
    telefone AS phone,
    animal AS pet,
    especie AS species,
    servico AS service,
    DATE_FORMAT(data_consulta, '%Y-%m-%d') AS date,
    periodo AS period,
    localidade AS location,
    observacoes AS notes,
    status,
    data_agendamento AS createdAt
  FROM agendamentos
`

// =====================================
// TESTE DA API E DO BANCO
// =====================================

app.get('/api/health', asyncHandler(async (req, res) => {
  await dbPool.query('SELECT 1')

  res.json({
    status: 'ok',
    database: 'connected'
  })
}))

// =====================================
// USUÁRIOS - CREATE
// =====================================

app.post('/api/auth/register', asyncHandler(async (req, res) => {
  const { name, password } = req.body || {}
  const email = normalizeEmail(req.body?.email)

  if (
    !isNonEmptyString(name, 120) ||
    !isValidEmail(email) ||
    typeof password !== 'string' ||
    password.length < 8 ||
    password.length > 128
  ) {
    return res.status(400).json({
      error: 'Informe nome, e-mail válido e senha de 8 a 128 caracteres.'
    })
  }

  const salt = crypto.randomBytes(16).toString('hex')
  const passwordHash = createPasswordHash(password, salt)

  try {
    const [result] = await dbPool.execute(
      `INSERT INTO usuarios
       (nome, email, senha_hash, salt)
       VALUES (?, ?, ?, ?)`,
      [name.trim(), email, passwordHash, salt]
    )

    const user = {
      id: result.insertId,
      name: name.trim(),
      email
    }

    res.status(201).json({
      token: createSession(user),
      user: publicUser(user)
    })
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        error: 'Este e-mail já possui uma conta.'
      })
    }

    throw error
  }
}))

// =====================================
// USUÁRIOS - READ / LOGIN
// =====================================

app.post('/api/auth/login', asyncHandler(async (req, res) => {
  const email = normalizeEmail(req.body?.email)
  const password = req.body?.password

  if (!isValidEmail(email) || typeof password !== 'string') {
    return res.status(401).json({
      error: 'E-mail ou senha incorretos.'
    })
  }

  const [rows] = await dbPool.execute(
    `SELECT id, nome AS name, email,
            senha_hash AS passwordHash, salt
     FROM usuarios
     WHERE email = ?
     LIMIT 1`,
    [email]
  )

  const user = rows[0]

  if (!user || password.length > 128) {
    return res.status(401).json({
      error: 'E-mail ou senha incorretos.'
    })
  }

  const submittedHash = Buffer.from(
    createPasswordHash(password, user.salt),
    'hex'
  )

  const storedHash = Buffer.from(user.passwordHash, 'hex')

  if (
    submittedHash.length !== storedHash.length ||
    !crypto.timingSafeEqual(submittedHash, storedHash)
  ) {
    return res.status(401).json({
      error: 'E-mail ou senha incorretos.'
    })
  }

  res.json({
    token: createSession(user),
    user: publicUser(user)
  })
}))

// =====================================
// USUÁRIOS - READ / CONTA LOGADA
// =====================================

app.get('/api/auth/me', requireSession, (req, res) => {
  res.json({
    user: publicUser(req.user)
  })
})

// =====================================
// USUÁRIOS - UPDATE
// =====================================

app.put('/api/auth/me', requireSession, asyncHandler(async (req, res) => {
  const { name } = req.body || {}
  const email = normalizeEmail(req.body?.email)

  if (
    !isNonEmptyString(name, 120) ||
    !isValidEmail(email)
  ) {
    return res.status(400).json({
      error: 'Informe um nome e um e-mail válidos.'
    })
  }

  try {
    await dbPool.execute(
      `UPDATE usuarios
       SET nome = ?, email = ?
       WHERE id = ?`,
      [name.trim(), email, req.user.id]
    )

    res.json({
      message: 'Dados atualizados com sucesso.',
      user: {
        id: req.user.id,
        name: name.trim(),
        email
      }
    })
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        error: 'Este e-mail já está sendo utilizado.'
      })
    }

    throw error
  }
}))

// =====================================
// USUÁRIOS - DELETE
// =====================================

app.delete('/api/auth/me', requireSession, asyncHandler(async (req, res) => {
  const [result] = await dbPool.execute(
    'DELETE FROM usuarios WHERE id = ?',
    [req.user.id]
  )

  if (result.affectedRows === 0) {
    return res.status(404).json({
      error: 'Usuário não encontrado.'
    })
  }

  for (const [token, userId] of sessions.entries()) {
    if (userId === req.user.id) {
      sessions.delete(token)
    }
  }

  res.status(204).end()
}))

// =====================================
// LOGOUT
// =====================================

app.post('/api/auth/logout', (req, res) => {
  const token = getBearerToken(req)

  if (token) sessions.delete(token)

  res.status(204).end()
})

// =====================================
// AGENDAMENTOS - READ
// =====================================

app.get('/api/appointments', requireSession, asyncHandler(async (req, res) => {
  const [rows] = await dbPool.execute(
    `${appointmentSelect}
     WHERE usuario_id = ?
     ORDER BY data_agendamento DESC`,
    [req.user.id]
  )

  res.json(rows)
}))

// =====================================
// AGENDAMENTOS - READ / UM AGENDAMENTO
// =====================================

app.get('/api/appointments/:id', requireSession, asyncHandler(async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({
      error: 'ID de agendamento inválido.'
    })
  }

  const [rows] = await dbPool.execute(
    `${appointmentSelect}
     WHERE id = ? AND usuario_id = ?
     LIMIT 1`,
    [Number(req.params.id), req.user.id]
  )

  if (rows.length === 0) {
    return res.status(404).json({
      error: 'Agendamento não encontrado.'
    })
  }

  res.json(rows[0])
}))

// =====================================
// AGENDAMENTOS - CREATE
// =====================================

app.post('/api/appointments', asyncHandler(async (req, res) => {
  const body = req.body || {}
  const validationError = validateAppointment(body)

  if (validationError) {
    return res.status(400).json({
      error: validationError
    })
  }

  const token = getBearerToken(req)
  const user = await getSessionUser(req)

  if (token && !user) {
    return res.status(401).json({
      error: 'Sua sessão expirou. Entre novamente na sua conta.'
    })
  }

  const appointment = formatAppointment(body)

  const [result] = await dbPool.execute(
    `INSERT INTO agendamentos
     (
       usuario_id,
       tutor,
       telefone,
       animal,
       especie,
       servico,
       data_consulta,
       periodo,
       localidade,
       observacoes,
       status
     )
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
    [
      user ? user.id : null,
      appointment.owner,
      appointment.phone,
      appointment.pet,
      appointment.species,
      appointment.service,
      appointment.date,
      appointment.period,
      appointment.location || null,
      appointment.notes || null
    ]
  )

  res.status(201).json({
    id: result.insertId,
    ...appointment,
    status: 'pending',
    linkedToAccount: Boolean(user)
  })
}))

// =====================================
// AGENDAMENTOS - UPDATE
// =====================================

app.put('/api/appointments/:id', requireSession, asyncHandler(async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({
      error: 'ID de agendamento inválido.'
    })
  }

  const body = req.body || {}
  const validationError = validateAppointment(body)

  if (validationError) {
    return res.status(400).json({
      error: validationError
    })
  }

  const appointment = formatAppointment(body)

  const [result] = await dbPool.execute(
    `UPDATE agendamentos
     SET tutor = ?,
         telefone = ?,
         animal = ?,
         especie = ?,
         servico = ?,
         data_consulta = ?,
         periodo = ?,
         localidade = ?,
         observacoes = ?
     WHERE id = ? AND usuario_id = ?`,
    [
      appointment.owner,
      appointment.phone,
      appointment.pet,
      appointment.species,
      appointment.service,
      appointment.date,
      appointment.period,
      appointment.location || null,
      appointment.notes || null,
      Number(req.params.id),
      req.user.id
    ]
  )

  if (result.affectedRows === 0) {
    const [rows] = await dbPool.execute(
      `SELECT id FROM agendamentos
       WHERE id = ? AND usuario_id = ?
       LIMIT 1`,
      [Number(req.params.id), req.user.id]
    )

    if (rows.length === 0) {
      return res.status(404).json({
        error: 'Agendamento não encontrado.'
      })
    }
  }

  res.json({
    message: 'Agendamento atualizado com sucesso.',
    id: Number(req.params.id),
    ...appointment
  })
}))

// =====================================
// AGENDAMENTOS - DELETE
// =====================================

app.delete('/api/appointments/:id', requireSession, asyncHandler(async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({
      error: 'ID de agendamento inválido.'
    })
  }

  const [result] = await dbPool.execute(
    `DELETE FROM agendamentos
     WHERE id = ? AND usuario_id = ?`,
    [Number(req.params.id), req.user.id]
  )

  if (result.affectedRows === 0) {
    return res.status(404).json({
      error: 'Agendamento não encontrado.'
    })
  }

  res.status(204).end()
}))

// =====================================
// MENSAGENS - CREATE
// =====================================

app.post('/api/contact', asyncHandler(async (req, res) => {
  const body = req.body || {}
  const email = normalizeEmail(body.email)

  if (
    !isNonEmptyString(body.name, 120) ||
    !isValidEmail(email) ||
    !isNonEmptyString(body.subject, 120) ||
    !isNonEmptyString(body.message, 2000) ||
    (body.phone !== undefined && typeof body.phone !== 'string') ||
    (typeof body.phone === 'string' && body.phone.length > 40)
  ) {
    return res.status(400).json({
      error: 'Confira os dados da mensagem e tente novamente.'
    })
  }

  const [result] = await dbPool.execute(
    `INSERT INTO mensagens
     (nome, email, telefone, assunto, mensagem)
     VALUES (?, ?, ?, ?, ?)`,
    [
      body.name.trim(),
      email,
      typeof body.phone === 'string' ? body.phone.trim() : null,
      body.subject.trim(),
      body.message.trim()
    ]
  )

  res.status(201).json({
    id: result.insertId,
    message: 'Mensagem salva no banco de dados.'
  })
}))

// =====================================
// MENSAGENS - READ / LISTAR
// =====================================

app.get('/api/contact', requireAdmin, asyncHandler(async (req, res) => {
  const [rows] = await dbPool.execute(
    `SELECT
       id,
       nome AS name,
       email,
       telefone AS phone,
       assunto AS subject,
       mensagem AS message,
       data_envio AS createdAt
     FROM mensagens
     ORDER BY data_envio DESC`
  )

  res.json(rows)
}))

// =====================================
// MENSAGENS - READ / UMA MENSAGEM
// =====================================

app.get('/api/contact/:id', requireAdmin, asyncHandler(async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({
      error: 'ID de mensagem inválido.'
    })
  }

  const [rows] = await dbPool.execute(
    `SELECT
       id,
       nome AS name,
       email,
       telefone AS phone,
       assunto AS subject,
       mensagem AS message,
       data_envio AS createdAt
     FROM mensagens
     WHERE id = ?
     LIMIT 1`,
    [Number(req.params.id)]
  )

  if (rows.length === 0) {
    return res.status(404).json({
      error: 'Mensagem não encontrada.'
    })
  }

  res.json(rows[0])
}))

// =====================================
// MENSAGENS - UPDATE
// =====================================

app.put('/api/contact/:id', requireAdmin, asyncHandler(async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({
      error: 'ID de mensagem inválido.'
    })
  }

  const body = req.body || {}
  const email = normalizeEmail(body.email)

  if (
    !isNonEmptyString(body.name, 120) ||
    !isValidEmail(email) ||
    !isNonEmptyString(body.subject, 120) ||
    !isNonEmptyString(body.message, 2000) ||
    (body.phone !== undefined && body.phone !== null && typeof body.phone !== 'string') ||
    (typeof body.phone === 'string' && body.phone.length > 40)
  ) {
    return res.status(400).json({
      error: 'Confira os dados da mensagem.'
    })
  }

  const [result] = await dbPool.execute(
    `UPDATE mensagens
     SET nome = ?,
         email = ?,
         telefone = ?,
         assunto = ?,
         mensagem = ?
     WHERE id = ?`,
    [
      body.name.trim(),
      email,
      typeof body.phone === 'string' ? body.phone.trim() : null,
      body.subject.trim(),
      body.message.trim(),
      Number(req.params.id)
    ]
  )

  if (result.affectedRows === 0) {
    const [rows] = await dbPool.execute(
      'SELECT id FROM mensagens WHERE id = ? LIMIT 1',
      [Number(req.params.id)]
    )

    if (rows.length === 0) {
      return res.status(404).json({
        error: 'Mensagem não encontrada.'
      })
    }
  }

  res.json({
    message: 'Mensagem atualizada com sucesso.'
  })
}))

// =====================================
// MENSAGENS - DELETE
// =====================================

app.delete('/api/contact/:id', requireAdmin, asyncHandler(async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({
      error: 'ID de mensagem inválido.'
    })
  }

  const [result] = await dbPool.execute(
    'DELETE FROM mensagens WHERE id = ?',
    [Number(req.params.id)]
  )

  if (result.affectedRows === 0) {
    return res.status(404).json({
      error: 'Mensagem não encontrada.'
    })
  }

  res.status(204).end()
}))

// =====================================
// NEWSLETTER
// =====================================

app.post('/api/newsletter', (req, res) => {
  const email = normalizeEmail(req.body?.email)

  if (!isValidEmail(email)) {
    return res.status(400).json({
      error: 'Informe um e-mail válido.'
    })
  }

  newsletterSubscribers.add(email)

  res.status(201).json({
    message: 'E-mail cadastrado temporariamente no servidor.'
  })
})

// =====================================
// ROTAS NÃO ENCONTRADAS
// =====================================

app.use('/api', (req, res) => {
  res.status(404).json({
    error: 'Rota da API não encontrada.'
  })
})

// =====================================
// FRONTEND
// =====================================

app.use(express.static(frontendPath))

// =====================================
// TRATAMENTO DE ERROS
// =====================================

app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(err)
  }

  let status = err.status || 500
  let message = 'Erro interno do servidor.'

  if (err.type === 'entity.parse.failed') {
    status = 400
    message = 'O corpo da solicitação não contém JSON válido.'
  } else if (err.type === 'entity.too.large') {
    status = 413
    message = 'A solicitação excede o tamanho permitido.'
  } else if (err.code === 'ER_ACCESS_DENIED_ERROR') {
    message = 'Acesso ao MySQL negado. Confira usuário e senha.'
  } else if (
    err.code === 'ER_BAD_DB_ERROR' ||
    err.code === 'ER_DBACCESS_DENIED_ERROR'
  ) {
    message = 'Banco de dados não encontrado ou sem permissão.'
  } else if (err.code === 'ER_NO_SUCH_TABLE') {
    message = 'Uma tabela necessária não foi encontrada no banco de dados.'
  } else if (
    err.code === 'ECONNREFUSED' ||
    err.code === 'ENOTFOUND' ||
    err.code === 'ETIMEDOUT'
  ) {
    message = 'Não foi possível alcançar o servidor MySQL.'
  }

  console.error('Erro:', err)

  res.status(status).json({ error: message })
})

// =====================================
// INICIAR SERVIDOR
// =====================================

async function startServer() {
  const requiredVariables = [
    'DB_HOST',
    'DB_USER',
    'DB_PASSWORD',
    'DB_NAME'
  ]

  const missingVariables = requiredVariables.filter(
    variable => !process.env[variable]
  )

  if (missingVariables.length > 0) {
    console.error(
      'Variáveis ausentes no .env:',
      missingVariables.join(', ')
    )

    process.exitCode = 1
    return
  }

  try {
    const connection = await dbPool.getConnection()

    await connection.ping()

    console.log(`Conexão com MySQL estabelecida: ${process.env.DB_NAME}`)

    connection.release()

    app.listen(port, () => {
      console.log(`Meown disponível em http://localhost:${port}`)
    })
  } catch (error) {
    console.error('Não foi possível conectar ao MySQL.')
    console.error('Código:', error.code)
    console.error('Detalhes:', error.message)

    await dbPool.end()
    process.exitCode = 1
  }
}

startServer()
