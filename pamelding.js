// Midlertidig påmelding til kurs med faktura fra Fiken.
// Alt som hører til påmeldingen ligger her og i data/kurs.json, public/kurs.js.
// Fjernes når Stripe-betaling er på plass.
import fs from 'fs'
import path from 'path'
import rateLimit from 'express-rate-limit'

const SELGER = 'Artesana AS, org.nr. 931 783 084, Vulkan 30, 0175 Oslo, hei@studio-artesana.no'
const VILKAR_URL = 'https://studio-artesana.no/vilkar'

const VEIBESKRIVELSE = 'Du finner oss på gateplan, rett over gaten for Flerbrukshallen (vis-à-vis tigeren).'
const AVBESTILLING = [
  'Mer enn 7 dager før start: full refusjon',
  '2-7 dager før start: 50 % refusjon',
  'Under 48 timer før start: ingen refusjon',
  'Etter kursstart refunderes ikke timer du går glipp av',
  'Blir det for få påmeldte, avlyser vi kurset senest 48 timer før oppstart, og du får alt tilbake',
]
const ANGRERETT = 'Du har 14 dagers angrerett fra påmeldingen. Send oss en e-post innen fristen, gjerne med skjemaet under. Går du fra avtalen etter at kurset har startet, betaler du bare for timene du har vært med på.'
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

// Siste mulige forfallsdato: dagen før kursstart
function dagenForStart(kurs) {
  const d = new Date(`${kurs.datoer[0]}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 1)
  return datoTekst(d.toISOString().slice(0, 10))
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

  return { name, email, phone }
}

function kundeEpost(kurs, p) {
  const fornavn = p.name.split(/\s+/)[0]
  const dager = kurs.datoer.map((iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('nb-NO', { ...OSLO, day: 'numeric', month: 'long' }))
  const datoliste = `${dager.slice(0, -1).join(', ')} og ${dager.at(-1)}`
  const intro = `Takk for påmeldingen din, vi har nå reservert plassen din på ${kurs.tittel} med ${kurs.laerer}.`
  const sikring = 'Du får snart en faktura på e-post (sjekk søppelpost-mappen hvis du ikke finner den). Plassen din blir sikret når fakturaen er betalt, fristen er 48 timer.'
  const kursLinjer = [`${kurs.ukedag} kl. ${kurs.tid}`, datoliste, kurs.sted, `${kurs.pris} kr for hele kurset`]

  const text = [
    `Hei ${fornavn},`,
    intro, '',
    'Slik sikrer du plassen', sikring, '',
    'Kurset', ...kursLinjer, VEIBESKRIVELSE, '',
    ...(kurs.huskeliste ? ['Husk å ta med', kurs.huskeliste] : []),
    'Vi gleder oss til å danse med deg! 🩷', '',
    'Har du spørsmål? Bare svar på denne e-posten.',
    'Varm hilsen,', 'Studio A',
    '– – –', '',
    'DET PRAKTISKE',
    'Hvis du må avbestille:', ...AVBESTILLING.map((a) => `* ${a}`), '',
    `Angrerett: ${ANGRERETT}`, '',
    ...ANGRESKJEMA(kurs.tittel), '',
    `Salgsvilkår: ${VILKAR_URL}`,
    SELGER,
  ].join('\n')

  const small = 'style="font-size:13px;color:#7a7570"'
  const html = `
    <p>Hei ${escapeHtml(fornavn)},<br>${escapeHtml(intro)}</p>
    <p><strong>Slik sikrer du plassen</strong><br>${escapeHtml(sikring)}</p>
    <p><strong>Kurset</strong><br>${kursLinjer.map(escapeHtml).join('<br>')}<br>${escapeHtml(VEIBESKRIVELSE)}</p>
    ${kurs.huskeliste ? `<p><strong>Husk å ta med</strong><br>${escapeHtml(kurs.huskeliste)}</p>` : ''}
    <p>Vi gleder oss til å danse med deg! 🩷</p>
    <p>Har du spørsmål? Bare svar på denne e-posten.</p>
    <p>Varm hilsen,<br>Studio A</p>
    <hr style="border:none;border-top:1px solid #ead9d4;margin:28px 0">
    <p ${small}><strong>Det praktiske</strong></p>
    <p ${small}>Hvis du må avbestille:</p>
    <ul ${small}>${AVBESTILLING.map((a) => `<li>${escapeHtml(a)}</li>`).join('')}</ul>
    <p ${small}>Angrerett: ${escapeHtml(ANGRERETT)}</p>
    <p ${small.replace('"', '"border:1px solid #ead9d4;padding:10px;')}>${ANGRESKJEMA(kurs.tittel).map(escapeHtml).join('<br>')}</p>
    <p ${small}>Salgsvilkår: <a href="${VILKAR_URL}">${VILKAR_URL}</a><br>${escapeHtml(SELGER)}</p>
  `
  return { subject: kurs.epostEmne || `Påmelding: ${kurs.tittel}`, text, html }
}

function studioEpost(kurs, p, now) {
  const linjer = [
    ['Navn', p.name],
    ['E-post', p.email],
    ['Telefon', p.phone],
    ['Påmeldt', tidspunktTekst(now)],
    ['Kurs', `${kurs.tittel} (oppstart ${datoTekst(kurs.datoer[0])})`],
    ['Beløp', `${kurs.pris} kr`],
  ]
  const paaminnelse = `Husk å sende faktura fra Fiken med 48 timers betalingsfrist fra du sender den, men forfall senest ${dagenForStart(kurs)} (dagen før kursstart).`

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
