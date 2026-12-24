(function () {
  try {
    var saved = localStorage.getItem('directtransfer-theme');
    var theme = saved === 'dark' ? 'dark' : 'light';
    var doc = document.documentElement;
    var meta = document.getElementById('theme-color-meta');
    if (theme === 'light') {
      doc.setAttribute('data-theme', 'light');
      doc.classList.remove('dark');
      if (meta) meta.setAttribute('content', '#f8fafc');
    } else {
      doc.removeAttribute('data-theme');
      doc.classList.add('dark');
      if (meta) meta.setAttribute('content', '#05080f');
    }
  } catch (e) {}
})();
