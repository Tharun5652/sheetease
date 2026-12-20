// Applies the saved theme before the first paint so the page never flashes the wrong colours.
try {
  var u = JSON.parse(localStorage.getItem('sheetease.ui') || '{}').state || {}
  var d = u.theme === 'dark' || ((!u.theme || u.theme === 'system') && matchMedia('(prefers-color-scheme: dark)').matches)
  if (d) { document.documentElement.classList.add('dark'); document.documentElement.dataset.theme = 'dark' }
} catch (e) {}
