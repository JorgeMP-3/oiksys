// Light or dark, as the portal around it: it says so in the name of the frame (docs/contracts/oiksys-caja-v1.md).
document.documentElement.dataset.mode = /;mode=(light|dark)$/.exec(window.name)?.[1] ?? "light";
const form = document.querySelector("form");
const metres = new Intl.NumberFormat("es-ES", { style: "unit", unit: "meter", maximumFractionDigits: 3 });
function calculate() {
  const { lengthCm, pieces } = form.elements;
  form.querySelector("output").value = form.checkValidity()
    ? metres.format(lengthCm.valueAsNumber * pieces.valueAsNumber / 100) : "—";
}
form.addEventListener("input", calculate);
form.addEventListener("submit", event => event.preventDefault());
calculate();
