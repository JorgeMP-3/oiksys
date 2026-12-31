const copy = document.querySelector("#copy");
if (copy) {
  const field = document.querySelector("#key");
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(field.value);
      copy.textContent = copy.dataset.success;
    } catch {
      field.select();
      copy.textContent = copy.dataset.manual;
    }
  };
  window.addEventListener("pagehide", () => {
    field.value = "";
    field.removeAttribute("value");
  });
}

const messages = document.querySelector("#messages");
if (messages) {
  const offline = document.querySelector("#offline");
  let previous;
  async function refresh() {
    try {
      if (document.hidden) return;
      const response = await fetch(messages.dataset.url);
      if (!response.ok) throw Error();
      const html = await response.text();
      if (html !== previous) {
        messages.innerHTML = html;
        previous = html;
      }
      offline.hidden = true;
    } catch {
      offline.hidden = false;
    } finally {
      setTimeout(refresh, 2000);
    }
  }
  setTimeout(refresh, 2000);
  const input = document.querySelector("textarea");
  input?.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      input.form.requestSubmit();
    }
  });
}
