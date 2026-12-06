/* Progressive enhancement: the button starts hidden and the script reveals it,
   so without JavaScript the page still works and the token is copied by hand.
   Labels travel as data attributes, so the script holds no user data. */
export const script = `(() => {
  const btn = document.currentScript.previousElementSibling;
  const area = document.getElementById(btn.dataset.target);
  btn.hidden = false;
  btn.addEventListener("click", async () => {
    area.select();
    try {
      await navigator.clipboard.writeText(area.value);
      btn.textContent = btn.dataset.done;
    } catch {
      btn.textContent = btn.dataset.fail;
    }
  });
})();`;
