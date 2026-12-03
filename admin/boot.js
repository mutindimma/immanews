// Runs before anything else: never inside another site's frame (GitHub Pages cannot send
// X-Frame-Options), and apply the saved light/dark choice before the page paints.
if (window.top !== window.self) { document.documentElement.style.display = "none"; window.top.location = window.self.location; }
try { var t = localStorage.getItem("imma_studio_theme"); if (t) document.documentElement.setAttribute("data-theme", t); } catch (e) {}
