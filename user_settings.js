async function loadSettings() {
  const status = document.querySelector('[role="status"]')
  const settings = await browser.storage.local.get(['decode-method', 'encode-method']).catch(() => {
    status.textContent = 'Could not load preferences. Using Auto.'
    return {}
  })
  for (const select of document.querySelectorAll('select')) {
    select.value = settings[select.id] ?? 'auto'
    if (select.selectedIndex === -1) select.value = 'auto'
    let saved = select.value
    select.addEventListener('change', async () => {
      select.disabled = true
      try {
        await browser.storage.local.set({ [select.id]: select.value })
        saved = select.value
        status.textContent = ''
      } catch {
        select.value = saved
        status.textContent = 'Could not save preference.'
      } finally {
        select.disabled = false
      }
    })
    select.disabled = false
  }
}

loadSettings()
