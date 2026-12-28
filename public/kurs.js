// Midlertidig kurspåmelding (faktura fra Fiken). Henter kursdetaljer fra /api/kurs (data/kurs.json),
// fyller inn [data-kurs]-felter og håndterer påmeldingsskjemaet. Fjernes når Stripe er på plass.
(async function () {
  const datoKort = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('nb-NO', { day: 'numeric', month: 'long' })
  const datoLang = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('nb-NO', { weekday: 'long', day: 'numeric', month: 'long' })

  let kurs
  try {
    kurs = await (await fetch('/api/kurs')).json()
  } catch {
    return
  }

  const verdier = {
    tittel: kurs.tittel,
    laerer: kurs.laerer,
    tid: `${kurs.ukedag} kl. ${kurs.tid}`,
    oppstart: datoLang(kurs.datoer[0]),
    'oppstart-kort': datoKort(kurs.datoer[0]),
    uker: `${kurs.datoer.length} uker`,
    sted: kurs.sted,
    pris: `${kurs.pris} kr`,
    aldersgrense: `${kurs.aldersgrense} år eller eldre`,
  }
  document.querySelectorAll('[data-kurs]').forEach((el) => {
    if (verdier[el.dataset.kurs] !== undefined) el.textContent = verdier[el.dataset.kurs]
  })
  document.querySelectorAll('[data-kurs-datoer]').forEach((ul) => {
    ul.replaceChildren(...kurs.datoer.map((iso) => {
      const li = document.createElement('li')
      li.textContent = datoLang(iso)
      return li
    }))
  })

  // «Fullt»-modus: skjul påmeldingen, vis venteliste-melding
  document.querySelectorAll('[data-kurs-open]').forEach((el) => { el.hidden = kurs.full })
  document.querySelectorAll('[data-kurs-full]').forEach((el) => { el.hidden = !kurs.full })

  const form = document.getElementById('pameldingForm')
  if (!form) return

  // Sidepanel: åpnes fra «Meld deg på»-knappene, lukkes med ×, klikk utenfor eller Esc
  const drawer = document.getElementById('pameldingDrawer')
  let returnFocus = null

  // Panelet skal dekke teksten, men ikke videoen: bredden = fra videoens høyre kant til skjermkanten
  const video = document.querySelector('.workshop-video')
  function fitDrawer() {
    const panel = drawer.querySelector('.drawer')
    panel.style.width = ''
    if (!video || window.innerWidth < 900) return // mobil: vanlig fullbredde-panel
    const space = window.innerWidth - video.getBoundingClientRect().right
    if (space >= 520) panel.style.width = space + 'px'
  }
  window.addEventListener('resize', () => { if (!drawer.hidden) fitDrawer() })

  function openDrawer() {
    returnFocus = document.activeElement
    fitDrawer()
    drawer.hidden = false
    document.body.classList.add('drawer-open')
    requestAnimationFrame(() => drawer.classList.add('open'))
    form.name.focus({ preventScroll: true })
  }

  function closeDrawer() {
    drawer.classList.remove('open')
    document.body.classList.remove('drawer-open')
    setTimeout(() => { drawer.hidden = true }, 300)
    if (returnFocus) returnFocus.focus()
  }

  document.querySelectorAll('[data-open-pamelding]').forEach((btn) => btn.addEventListener('click', openDrawer))
  drawer.querySelector('[data-close-pamelding]').addEventListener('click', closeDrawer)
  drawer.addEventListener('click', (e) => { if (e.target === drawer) closeDrawer() })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !drawer.hidden && !document.querySelector('.modal--small')) closeDrawer()
  })

  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    const status = document.getElementById('pameldingStatus')
    const btn = form.querySelector('button[type="submit"]')
    const btnText = btn.textContent

    btn.disabled = true
    btn.textContent = 'Sender...'
    status.textContent = ''
    status.className = 'form-status'

    const body = {
      name: form.name.value,
      email: form.email.value,
      phone: form.phone.value,
      nyhetsbrev: form.nyhetsbrev.checked,
      vilkar: form.vilkar.checked,
    }

    try {
      const res = await fetch('/pamelding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json()

      if (res.ok) {
        status.textContent = 'Påmeldingen er sendt. Du får faktura på e-post innen 24 timer.'
        status.classList.add('form-status--ok')
        form.reset()
        closeDrawer()
        window.showThanksPopup(
          'Takk for påmeldingen!',
          'Du får en faktura på e-post fra oss innen 24 timer. Betalingsfristen er 48 timer. Plassen din er bekreftet når fakturaen er betalt. Betaler du ikke innen fristen, slettes påmeldingen og plassen går til noen andre.'
        )
      } else {
        status.textContent = data.error || 'Noe gikk galt.'
        status.classList.add('form-status--error')
      }
    } catch {
      status.textContent = 'Noe gikk galt. Prøv igjen.'
      status.classList.add('form-status--error')
    } finally {
      btn.disabled = false
      btn.textContent = btnText
    }
  })
})()
