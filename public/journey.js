// Shared by the standalone invitation, Next.js and the admin preview.
(() => {
  function fit(el) {
    el.style.removeProperty('font-size')
    if (!el.clientWidth) return
    if (el.scrollWidth > el.clientWidth) {
      const size = parseFloat(getComputedStyle(el).fontSize)
      el.style.fontSize = size * el.clientWidth / el.scrollWidth * .96 + 'px'
    }
  }
  const sizes = typeof ResizeObserver === 'function'
    ? new ResizeObserver(entries => entries.forEach(({target}) => fit(target)))
    : null
  const seen = new WeakSet()

  function setup() {
    document.querySelectorAll('.guest-name,.poster-time,.poster-date').forEach(el => {
      if (!seen.has(el)) {
        sizes?.observe(el)
        seen.add(el)
      }
      fit(el)
    })
  }

  addEventListener('resize', setup)
  document.fonts?.addEventListener('loadingdone', setup)
  new MutationObserver(setup).observe(document.body, {
    childList:true, subtree:true, characterData:true,
    attributes:true, attributeFilter:['open']
  })
  setup()
})()
