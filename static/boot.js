// Applies the saved theme before first paint so light-mode visitors don't see a dark flash.
try { if (localStorage.getItem("cg-theme") === "light") document.documentElement.setAttribute("data-theme", "light"); } catch (_) {}
