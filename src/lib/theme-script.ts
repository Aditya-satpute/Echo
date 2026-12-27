/** Runs before first paint, so the saved theme and sidebar width never flash. */
export const themeScript = `(function(){var t;try{t=localStorage.getItem("theme")}catch(e){}
document.documentElement.dataset.theme=t||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");
var w;try{w=parseInt(localStorage.getItem("side-width"))}catch(e){}
if(w)document.documentElement.style.setProperty("--side-width",w+"px")})()`;
