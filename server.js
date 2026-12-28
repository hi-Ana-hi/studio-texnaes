import 'dotenv/config'
import express from 'express'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'
import nodemailer from 'nodemailer'
import rateLimit from 'express-rate-limit'
import { registerPamelding } from './pamelding.js'

const app = express()
const PORT = process.env.PORT || 3000
const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Gammelt domene og www sendes permanent (301) til studio-artesana.no, med samme sti
const PRIMARY_HOST = 'studio-artesana.no'
const REDIRECT_HOSTS = ['studio-texnaes.no', 'www.studio-texnaes.no', 'www.studio-artesana.no']
app.use((req, res, next) => {
  if (REDIRECT_HOSTS.includes(req.hostname)) {
    return res.redirect(301, `https://${PRIMARY_HOST}${req.originalUrl}`)
  }
  next()
})

app.use(express.static(path.join(__dirname, 'public')))
app.use(express.json())

app.get('/studioT.mp4', (req, res) => {
  const filePath = path.join(__dirname, 'public', 'studioT.mp4')
  const stat = fs.statSync(filePath)
  const fileSize = stat.size
  const range = req.headers.range

  if (range) {
    const [startStr, endStr] = range.replace(/bytes=/, '').split('-')
    const start = parseInt(startStr, 10)
    const end = endStr ? parseInt(endStr, 10) : fileSize - 1
    const chunkSize = end - start + 1
    const stream = fs.createReadStream(filePath, { start, end })
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': 'video/mp4',
    })
    stream.pipe(res)
  } else {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': 'video/mp4',
      'Accept-Ranges': 'bytes',
    })
    fs.createReadStream(filePath).pipe(res)
  }
})

const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutter
  max: 5,
  message: { error: 'For mange forsøk. Prøv igjen om 15 minutter.' },
})

// MAIL_DRY_RUN=1 skriver e-postene til konsollen i stedet for å sende dem (for lokal testing)
const transporter = process.env.MAIL_DRY_RUN
  ? nodemailer.createTransport({ jsonTransport: true })
  : nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: false,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  })

registerPamelding(app, transporter, __dirname)

app.post('/contact', contactLimiter, async (req, res) => {
  const { name, email, message } = req.body

  if (!name || !email || !message) {
    return res.status(400).json({ error: 'Alle felt må fylles ut.' })
  }

  try {
    await transporter.sendMail({
      from: `"Studio A" <${process.env.SMTP_USER}>`,
      to: 'hei@studio-artesana.no',
      replyTo: email,
      subject: `Ny henvendelse fra ${name}`,
      text: `Navn: ${name}\nE-post: ${email}\n\n${message}`,
      html: `
        <p><strong>Navn:</strong> ${name}</p>
        <p><strong>E-post:</strong> ${email}</p>
        <br>
        <p>${message.replace(/\n/g, '<br>')}</p>
      `,
    })

    res.json({ ok: true })
  } catch (err) {
    console.error('Mail error:', err)
    res.status(500).json({ error: 'Kunne ikke sende melding. Prøv igjen senere.' })
  }
})

app.get('/tilgjengelighet', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'tilgjengelighet.html'))
})

app.get('/workshops', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'workshops.html'))
})

app.get('/iryna', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'iryna.html'))
})

app.get('/personvern', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'personvern.html'))
})

app.get('/vilkar', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'vilkar.html'))
})

app.post('/contact-leie', contactLimiter, async (req, res) => {
  const { name, email, message } = req.body

  if (!name || !email || !message) {
    return res.status(400).json({ error: 'Alle felt må fylles ut.' })
  }

  try {
    await transporter.sendMail({
      from: `"Studio A" <${process.env.SMTP_USER}>`,
      to: 'leie@studio-artesana.no',
      replyTo: email,
      subject: `Leieforespørsel fra ${name}`,
      text: `Navn: ${name}\nE-post: ${email}\n\n${message}`,
      html: `
        <p><strong>Navn:</strong> ${name}</p>
        <p><strong>E-post:</strong> ${email}</p>
        <br>
        <p>${message.replace(/\n/g, '<br>')}</p>
      `,
    })

    res.json({ ok: true })
  } catch (err) {
    console.error('Mail error:', err)
    res.status(500).json({ error: 'Kunne ikke sende melding. Prøv igjen senere.' })
  }
})

app.listen(PORT, () => {
  console.log(`Studio A running at http://localhost:${PORT}`)
})
