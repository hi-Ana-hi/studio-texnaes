// Midlertidig påmelding til kurs med faktura fra Fiken.
// Alt som hører til påmeldingen ligger her og i data/kurs.json, public/kurs.js.
// Fjernes når Stripe-betaling er på plass.
import fs from 'fs'
import path from 'path'
import rateLimit from 'express-rate-limit'

const SELGER = 'Artesana AS, org.nr. 931 783 084, Vulkan 30, 0175 Oslo, hei@studio-artesana.no'
const VILKAR_URL = 'https://studio-artesana.no/vilkar'

const KVITTERING = [
  'Takk for påmeldingen! Du får en faktura på e-post fra oss innen 24 timer.',
  'Betalingsfristen er 48 timer. Plassen din er bekreftet når fakturaen er betalt.',
  'Betaler du ikke innen fristen, slettes påmeldingen og plassen går til noen andre.',
].join(' ')
const SPAM = 'Finner du ikke fakturaen? Sjekk spam-mappen din, da noen av e-postene våre kan bli filtrert som søppelpost.'

const AVBESTILLING = [
  'Mer enn 7 dager før kursstart: full refusjon',
  '2–7 dager før kursstart: 50 % refusjon',
  'Under 48 timer før kursstart, eller uteblivelse: ingen refusjon',
  'Timer du går glipp av etter at kurset har startet, refunderes ikke',
  'Kurset trenger et minimum antall deltakere. Blir det for få påmeldte, avlyses kurset, og du får beskjed senest 48 timer før oppstart',
  'Avlyser vi kurset, får alle full refusjon',
]
const ANGRERETT = 'Du har 14 dagers angrerett fra dagen du meldte deg på. Vil du gå fra avtalen, gi oss beskjed på e-post til hei@studio-artesana.no innen fristen. Du kan bruke angreskjemaet nedenfor, men det er ikke påkrevd. Starter kurset før angrefristen er ute, har du bedt oss om å starte som planlagt, og går du fra avtalen etter kursstart, betaler du bare for timene som er gjennomført. Etter angrefristen gjelder avbestillingsreglene over.'
const ANGRESKJEMA = (tittel) => [
  'Angreskjema (fyll ut og send bare hvis du vil gå fra avtalen)',
  'Til: Artesana AS, Vulkan 30, 0175 Oslo, hei@studio-artesana.no',
  `Jeg underretter herved om at jeg ønsker å gå fra min avtale om kjøp av følgende tjeneste: ${tittel}`,
  'Avtalen ble inngått den:',
  'Navn:',
  'Adresse:',
  'Dato:',
  'Underskrift (bare hvis skjemaet sendes på papir):',
]

const lesKurs = (rootDir) => JSON.parse(fs.readFileSync(path.join(rootDir, 'data', 'kurs.json'), 'utf8'))

const escapeHtml = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;')

const OSLO = { timeZone: 'Europe/Oslo' }
const datoTekst = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('nb-NO', { ...OSLO, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const tidspunktTekst = (d) => d.toLocaleString('nb-NO', { ...OSLO, dateStyle: 'long', timeStyle: 'short' })

// Fakturafrist: 48 timer, men senest dagen før kursstart
export function fakturafrist(kurs, now) {
  const dagenFor = new Date(`${kurs.datoer[0]}T12:00:00Z`)
  dagenFor.setUTCDate(dagenFor.getUTCDate() - 1)
  const om48 = new Date(now.getTime() + 48 * 60 * 60 * 1000)
  return om48 < dagenFor
    ? tidspunktTekst(om48)
    : `${datoTekst(dagenFor.toISOString().slice(0, 10))} (dagen før kursstart)`
}

function validerPamelding(body) {
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const email = typeof body.email === 'string' ? body.email.trim() : ''
  const phone = typeof body.phone === 'string' ? body.phone.replace(/[\s-]/g, '') : ''

  if (!name || !email || !phone) return { error: 'Fyll ut navn, e-post og telefon.' }
  if (name.length > 100 || /[\r\n\t<>]/.test(name)) return { error: 'Navnet ser ikke riktig ut.' }
  if (email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) return { error: 'E-postadressen ser ikke riktig ut.' }
  if (!/^\+?[0-9]{8,15}$/.test(phone)) return { error: 'Telefonnummeret ser ikke riktig ut.' }
  if (body.vilkar !== true) return { error: 'Du må godta salgsvilkårene for å melde deg på.' }

  return { name, email, phone, nyhetsbrev: body.nyhetsbrev === true }
}

function kundeEpost(kurs, p) {
  const datoer = kurs.datoer.map(datoTekst)
  const kursLinjer = [
    `${kurs.tittel} med ${kurs.laerer}`,
    `${kurs.ukedag} kl. ${kurs.tid}, ${kurs.datoer.length} ganger`,
    `Sted: ${kurs.sted}`,
    `Pris: ${kurs.pris} kr for hele kurset`,
    `Aldersgrense: ${kurs.aldersgrense} år eller eldre`,
  ]

  const text = [
    `Hei ${p.name}!`, '',
    KVITTERING, '', SPAM, '',
    'KURSET', ...kursLinjer, '', 'Datoer:', ...datoer.map((d) => `- ${d}`), '',
    'AVBESTILLING', ...AVBESTILLING.map((a) => `- ${a}`), '',
    'ANGRERETT', ANGRERETT, '', ...ANGRESKJEMA(kurs.tittel), '',
    `Salgsvilkår: ${VILKAR_URL}`, '',
    `Selger: ${SELGER}`,
    'Har du spørsmål, kan du svare på denne e-posten.', '',
    'Hilsen Studio A',
  ].join('\n')

  const ul = (items) => `<ul>${items.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>`
  const html = `
    <p>Hei ${escapeHtml(p.name)}!</p>
    <p>${escapeHtml(KVITTERING)}</p>
    <p><em>${escapeHtml(SPAM)}</em></p>
    <h3>Kurset</h3>${ul(kursLinjer)}
    <p><strong>Datoer:</strong></p>${ul(datoer)}
    <h3>Avbestilling</h3>${ul(AVBESTILLING)}
    <h3>Angrerett</h3><p>${escapeHtml(ANGRERETT)}</p>
    <p style="border:1px solid #ccc;padding:12px">${ANGRESKJEMA(kurs.tittel).map(escapeHtml).join('<br>')}</p>
    <p>Salgsvilkår: <a href="${VILKAR_URL}">${VILKAR_URL}</a></p>
    <p>Selger: ${escapeHtml(SELGER)}</p>
    <p>Har du spørsmål, kan du svare på denne e-posten.</p>
    <p>Hilsen Studio A</p>
  `
  return { subject: `Påmelding mottatt: ${kurs.tittel}`, text, html }
}

function studioEpost(kurs, p, now) {
  const linjer = [
    ['Navn', p.name],
    ['E-post', p.email],
    ['Telefon', p.phone],
    ['Påmeldt', tidspunktTekst(now)],
    ['Nyhetsbrev', p.nyhetsbrev ? 'Ja' : 'Nei'],
    ['Kurs', `${kurs.tittel} (oppstart ${datoTekst(kurs.datoer[0])})`],
    ['Beløp', `${kurs.pris} kr`],
  ]
  const paaminnelse = `Husk å sende faktura fra Fiken med forfall ${fakturafrist(kurs, now)}.`

  const text = [...linjer.map(([k, v]) => `${k}: ${v}`), '', paaminnelse].join('\n')
  const html = `
    ${linjer.map(([k, v]) => `<p><strong>${k}:</strong> ${escapeHtml(v)}</p>`).join('')}
    <p><strong>${escapeHtml(paaminnelse)}</strong></p>
  `
  return { subject: `Ny påmelding – send faktura: ${p.name}`, text, html }
}

export function registerPamelding(app, transporter, rootDir) {
  const pameldingLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutter
    max: 5,
    message: { error: 'For mange forsøk. Prøv igjen om 15 minutter.' },
  })

  app.get('/api/kurs', (req, res) => {
    res.json(lesKurs(rootDir))
  })

  app.post('/pamelding', pameldingLimiter, async (req, res) => {
    const kurs = lesKurs(rootDir)
    if (kurs.full) {
      return res.status(409).json({ error: 'Kurset er fullt. Send oss en melding for venteliste.' })
    }

    const p = validerPamelding(req.body || {})
    if (p.error) return res.status(400).json({ error: p.error })

    const now = new Date()
    const from = `"Studio A" <${process.env.SMTP_USER}>`
    const send = async (mail) => {
      const info = await transporter.sendMail({ from, ...mail })
      if (process.env.MAIL_DRY_RUN) console.log('[MAIL_DRY_RUN]', info.message)
    }

    try {
      await send({ to: 'hei@studio-artesana.no', replyTo: p.email, ...studioEpost(kurs, p, now) })
    } catch (err) {
      console.error('Mail error (påmelding, studio):', err)
      return res.status(500).json({ error: 'Kunne ikke sende påmeldingen. Prøv igjen senere.' })
    }

    // Påmeldingen er registrert hos studioet; feiler kvitteringen, får kunden likevel bekreftelse på siden
    try {
      await send({ to: p.email, replyTo: 'hei@studio-artesana.no', ...kundeEpost(kurs, p) })
    } catch (err) {
      console.error('Mail error (påmelding, kunde):', err)
    }

    res.json({ ok: true })
  })
}
