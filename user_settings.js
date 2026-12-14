async function loadSettings() {
  const selects = document.querySelectorAll('select')
  const settings = await browser.storage.local.get(['decode-method', 'encode-method'])
  for (const select of selects) {
    select.value = settings[select.id] ?? 'auto'
    if (select.selectedIndex === -1) select.value = 'auto'
    select.addEventListener('change', () =>
      browser.storage.local.set({ [select.id]: select.value }),
    )
  }
}

loadSettings()
