try {
  const stored = localStorage.getItem('kyze-theme')
  document.documentElement.dataset.theme = ['light', 'dark', 'system'].includes(stored) ? stored : 'system'
} catch {
  document.documentElement.dataset.theme = 'system'
}
